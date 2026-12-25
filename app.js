
const { PDFDocument, degrees } = PDFLib;

pdfjsLib.GlobalWorkerOptions.workerSrc =
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

const $ = id => document.getElementById(id);

let selectedTool = "";
let files = [];

const toolInfo = {
  merge: ["Merge PDF", "Combine multiple PDF files into one document.", "pdf"],
  split: ["Split PDF", "Save every page as a separate PDF.", "pdf"],
  compress: ["Compress PDF", "Create a smaller image-based PDF.", "pdf"],
  pdfjpg: ["PDF to JPG", "Convert PDF pages into JPG images.", "pdf"],
  jpgpdf: ["JPG to PDF", "Combine images into a PDF.", "image"],
  rotate: ["Rotate PDF", "Rotate every page of your PDF.", "pdf"],
  text: ["PDF to Text", "Extract selectable text from your PDF.", "pdf"],
  extract: ["Extract Pages", "Save selected pages from a PDF.", "pdf"]
};

// SELECT TOOL

document.querySelectorAll(".tool-card").forEach(card => {
  card.addEventListener("click", () => {
    document.querySelectorAll(".tool-card").forEach(c =>
      c.classList.remove("selected")
    );

    card.classList.add("selected");

    selectedTool = card.dataset.tool;

    const info = toolInfo[selectedTool];

    $("workspaceTitle").textContent = info[0];
    $("workspaceDescription").textContent = info[1];

    $("fileInput").accept =
      info[2] === "image" ? ".jpg,.jpeg,.png" : ".pdf";

    $("fileInput").multiple =
      ["merge", "jpgpdf"].includes(selectedTool);

    files = [];
    $("fileInput").value = "";
    renderFiles();

    $("extraOptions").innerHTML =
      selectedTool === "extract"
        ? '<input id="pageRange" placeholder="Pages e.g. 1, 3, 5-7">'
        : "";

    $("status").textContent = "";

    $("workspace").scrollIntoView({
      behavior: "smooth"
    });
  });
});

// FILE UPLOAD

$("browseBtn").onclick = () => $("fileInput").click();

$("fileInput").addEventListener("change", event => {
  addFiles(event.target.files);
});

function addFiles(list) {
  const isImage = selectedTool === "jpgpdf";

  for (const file of list) {
    const valid = isImage
      ? ["image/jpeg", "image/png"].includes(file.type)
      : file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf");

    if (!valid) {
      $("status").textContent = "Please select supported files.";
      continue;
    }

    if (file.size > 100 * 1024 * 1024) {
      $("status").textContent = "File exceeds 100 MB.";
      continue;
    }

    if (!files.includes(file)) {
      if (["merge", "jpgpdf"].includes(selectedTool) || files.length === 0) {
        files.push(file);
      }
    }
  }

  renderFiles();
}

function renderFiles() {
  $("fileList").innerHTML = "";

  files.forEach((file, index) => {
    const item = document.createElement("div");
    item.className = "file-item";

    const name = document.createElement("span");

    name.textContent =
      `${file.name} · ${(file.size / 1024 / 1024).toFixed(2)} MB`;

    const remove = document.createElement("button");
    remove.textContent = "Remove";

    remove.onclick = () => {
      files.splice(index, 1);
      renderFiles();
    };

    item.append(name, remove);
    $("fileList").append(item);
  });

  $("processBtn").disabled =
    !selectedTool || files.length === 0;
}

// DRAG AND DROP

const dropzone = $("dropzone");

dropzone.addEventListener("dragover", event => {
  event.preventDefault();
  dropzone.classList.add("dragover");
});

dropzone.addEventListener("dragleave", () => {
  dropzone.classList.remove("dragover");
});

dropzone.addEventListener("drop", event => {
  event.preventDefault();
  dropzone.classList.remove("dragover");
  addFiles(event.dataTransfer.files);
});

// CLEAR FILES

$("clearBtn").onclick = () => {
  files = [];
  $("fileInput").value = "";
  renderFiles();
  $("status").textContent = "";
};

// DOWNLOAD FUNCTION

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

async function processPDF() {
  return PDFDocument.load(await files[0].arrayBuffer());
}

// PROCESS TOOLS

async function runTool() {
  if (!selectedTool || !files.length) return;

  $("processBtn").disabled = true;
  $("status").textContent = "Processing your files...";

  try {

    // MERGE PDF

    if (selectedTool === "merge") {
      const merged = await PDFDocument.create();

      for (const file of files) {
        const doc = await PDFDocument.load(await file.arrayBuffer());

        const pages = await merged.copyPages(
          doc,
          doc.getPageIndices()
        );

        pages.forEach(page => merged.addPage(page));
      }

      saveBlob(
        new Blob([await merged.save()], {
          type: "application/pdf"
        }),
        "merged.pdf"
      );
    }

    // SPLIT PDF

    if (selectedTool === "split") {
      const doc = await processPDF();
      const zip = new JSZip();

      for (let i = 0; i < doc.getPageCount(); i++) {
        const part = await PDFDocument.create();

        const [page] = await part.copyPages(doc, [i]);

        part.addPage(page);

        zip.file(
          `page-${i + 1}.pdf`,
          await part.save()
        );
      }

      saveBlob(
        await zip.generateAsync({ type: "blob" }),
        "split-pages.zip"
      );
    }

    // ROTATE PDF

    if (selectedTool === "rotate") {
      const doc = await processPDF();

      doc.getPages().forEach(page => {
        page.setRotation(
          degrees((page.getRotation().angle + 90) % 360)
        );
      });

      saveBlob(
        new Blob([await doc.save()], {
          type: "application/pdf"
        }),
        "rotated.pdf"
      );
    }

    // EXTRACT PAGES

    if (selectedTool === "extract") {
      const doc = await processPDF();

      const range = $("pageRange")?.value.trim();

      if (!range) {
        throw new Error("Enter page numbers, e.g. 1, 3, 5-7.");
      }

      const indexes = new Set();

      range.split(",").forEach(part => {
        const values = part.trim().split("-").map(Number);

        const start = values[0];
        const end = values.length > 1 ? values[1] : start;

        if (
          !Number.isInteger(start) ||
          !Number.isInteger(end) ||
          start < 1 ||
          end < start ||
          end > doc.getPageCount()
        ) {
          throw new Error("Invalid page range.");
        }

        for (let p = start; p <= end; p++) {
          indexes.add(p - 1);
        }
      });

      const output = await PDFDocument.create();

      const pages = await output.copyPages(
        doc,
        [...indexes].sort((a, b) => a - b)
      );

      pages.forEach(page => output.addPage(page));

      saveBlob(
        new Blob([await output.save()], {
          type: "application/pdf"
        }),
        "extracted-pages.pdf"
      );
    }

    // JPG TO PDF

    if (selectedTool === "jpgpdf") {
      const doc = await PDFDocument.create();

      for (const file of files) {
        const data = await file.arrayBuffer();

        const image = file.type === "image/png"
          ? await doc.embedPng(data)
          : await doc.embedJpg(data);

        const page = doc.addPage([
          image.width,
          image.height
        ]);

        page.drawImage(image, {
          x: 0,
          y: 0,
          width: image.width,
          height: image.height
        });
      }

      saveBlob(
        new Blob([await doc.save()], {
          type: "application/pdf"
        }),
        "images.pdf"
      );
    }

    // PDF TO JPG

    if (selectedTool === "pdfjpg") {
      const pdf = await pdfjsLib.getDocument({
        data: await files[0].arrayBuffer()
      }).promise;

      const zip = new JSZip();

      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);

        const viewport = page.getViewport({
          scale: 1.5
        });

        const canvas = document.createElement("canvas");

        canvas.width = viewport.width;
        canvas.height = viewport.height;

        await page.render({
          canvasContext: canvas.getContext("2d"),
          viewport
        }).promise;

        const blob = await new Promise(resolve => {
          canvas.toBlob(resolve, "image/jpeg", 0.9);
        });

        if (!blob) {
          throw new Error("Could not create image.");
        }

        zip.file(`page-${i}.jpg`, blob);
      }

      saveBlob(
        await zip.generateAsync({ type: "blob" }),
        "pdf-images.zip"
      );
    }

    // PDF TO TEXT

    if (selectedTool === "text") {
      const pdf = await pdfjsLib.getDocument({
        data: await files[0].arrayBuffer()
      }).promise;

      let text = "";

      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();

        text += `PAGE ${i}\n`;
        text += content.items.map(item => item.str).join(" ");
        text += "\n\n";
      }

      saveBlob(
        new Blob([text], {
          type: "text/plain;charset=utf-8"
        }),
        "extracted-text.txt"
      );
    }

    // COMPRESS PDF

    if (selectedTool === "compress") {
      $("status").textContent =
        "Rendering pages to create an image-based PDF...";

      const pdf = await pdfjsLib.getDocument({
        data: await files[0].arrayBuffer()
      }).promise;

      const { jsPDF } = window.jspdf;

      let output;

      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);

        const viewport = page.getViewport({
          scale: 1.1
        });

        const canvas = document.createElement("canvas");

        canvas.width = viewport.width;
        canvas.height = viewport.height;

        await page.render({
          canvasContext: canvas.getContext("2d"),
          viewport
        }).promise;

        const image = canvas.toDataURL("image/jpeg", 0.65);

        const width = viewport.width * 0.264583;
        const height = viewport.height * 0.264583;

        if (!output) {
          output = new jsPDF({
            orientation: width > height ? "landscape" : "portrait",
            unit: "mm",
            format: [width, height]
          });
        } else {
          output.addPage(
            [width, height],
            width > height ? "landscape" : "portrait"
          );
        }

        output.addImage(
          image,
          "JPEG",
          0,
          0,
          width,
          height
        );
      }

      saveBlob(
        output.output("blob"),
        "compressed.pdf"
      );
    }

    $("status").textContent =
      "Download started. Check your browser downloads.";

    $("downloadOverlay").classList.add("show");

  } catch (error) {
    $("status").textContent =
      error.message || "Something went wrong. Please try again.";

  } finally {
    $("processBtn").disabled = files.length === 0;
  }
}

$("processBtn").onclick = runTool;

// CLOSE DOWNLOAD POPUP

$("closeOverlay").onclick = () => {
  $("downloadOverlay").classList.remove("show");
};

// SEARCH

$("toolSearch").addEventListener("input", event => {
  const query = event.target.value.toLowerCase();

  document.querySelectorAll(".tool-card").forEach(card => {
    card.style.display =
      card.innerText.toLowerCase().includes(query)
        ? ""
        : "none";
  });
});

// CATEGORY FILTER

document.querySelectorAll(".category").forEach(button => {
  button.onclick = () => {
    document.querySelectorAll(".category").forEach(item => {
      item.classList.remove("active");
    });

    button.classList.add("active");

    document.querySelectorAll(".tool-card").forEach(card => {
      const category = button.dataset.category;

      card.style.display =
        category === "all" ||
        card.dataset.category === category
          ? ""
          : "none";
    });
  };
});

// THEME SWITCH

$("themeToggle").onclick = () => {
  document.body.classList.toggle("light");

  $("themeToggle").textContent =
    document.body.classList.contains("light") ? "☾" : "☀";
};
