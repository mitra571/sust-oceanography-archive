/* SUST Oceanography Study Portal Frontend */

const state = {
  staticMode: false,
  catalog: null,
  index: null,
  userState: { starred: [], reviewed: [], notes: {}, checklist: {} },
  program: "ALL",
  view: "overview", // 'overview' | 'semester' | 'search' | 'catalog' | 'hub'
  hubKind: null,    // 'exam' | 'books' | 'starred' | 'duplicates'
  semesterId: null,
  currentFolder: "",
  typeFilter: "ALL",
  sortBy: "name",
  searchQuery: "",
  ftsResults: [],
  duplicates: null,
  selectedFile: null,
  currentFilesList: [],
  syllabusExpanded: false,
  notesExpanded: false,
  checklistExpanded: false,
  booksExpanded: false,
};

const TYPE_GROUPS = {
  ALL: () => true,
  PDF: (f) => f.ext === ".pdf",
  SLIDES: (f) => [".ppt", ".pptx"].includes(f.ext),
  DOCS: (f) => [".doc", ".docx", ".xlsx", ".xls", ".csv"].includes(f.ext),
  CODE: (f) => [".r", ".py", ".m", ".ipynb", ".txt", ".md", ".json", ".sql", ".prj", ".html", ".sh"].includes(f.ext),
  GIS: (f) => [".shp", ".kmz", ".kml", ".geojson"].includes(f.ext),
  IMAGES: (f) => [".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg", ".bmp"].includes(f.ext),
  STARRED: (f) => state.userState.starred.includes(f.path),
};

function formatBytes(bytes) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let val = bytes;
  while (val >= 1024 && i < units.length - 1) { val /= 1024; i++; }
  return `${val.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function fileIcon(ext) {
  if (ext === ".pdf") return "📕";
  if ([".ppt", ".pptx"].includes(ext)) return "📊";
  if ([".doc", ".docx"].includes(ext)) return "📝";
  if ([".xls", ".xlsx", ".csv"].includes(ext)) return "📈";
  if ([".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg"].includes(ext)) return "🖼️";
  if ([".r", ".py", ".ipynb", ".m", ".js", ".html", ".sql"].includes(ext)) return "💻";
  if ([".shp", ".kmz", ".kml", ".dbf", ".shx", ".prj", ".geojson"].includes(ext)) return "🗺️";
  if ([".zip", ".rar", ".7z"].includes(ext)) return "🗜️";
  return "📄";
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function highlightCode(text, ext) {
  const codeExts = [".r", ".py", ".m", ".sql", ".js", ".json"];
  if (!codeExts.includes(ext.toLowerCase())) return escapeHtml(text);

  let html = escapeHtml(text);
  // Comments (# or // or --)
  html = html.replace(/(#.*$|\/\/.*$|--.*$)/gm, '<span class="tok-cmt">$1</span>');
  // Strings
  html = html.replace(/(&quot;.*?&quot;|&#39;.*?&#39;|'.*?')/g, '<span class="tok-str">$1</span>');
  // Keywords
  html = html.replace(
    /\b(library|require|function|return|if|else|for|while|in|import|from|def|class|SELECT|FROM|WHERE|JOIN|GROUP BY|ORDER BY|TRUE|FALSE|NULL|None|True|False)\b/g,
    '<span class="tok-kw">$1</span>'
  );
  // Numbers
  html = html.replace(/\b(\d+(?:\.\d+)?)\b/g, '<span class="tok-num">$1</span>');
  return html;
}

async function saveUserState() {
  document.getElementById("starredCount").textContent =
    state.userState.starred.length + state.userState.reviewed.length;
  if (state.staticMode) {
    localStorage.setItem("ocg_user_state", JSON.stringify(state.userState));
    return;
  }
  await fetch("/api/user-state", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(state.userState),
  });
}

function toggleStar(path) {
  const idx = state.userState.starred.indexOf(path);
  if (idx >= 0) state.userState.starred.splice(idx, 1);
  else state.userState.starred.push(path);
  saveUserState();
  renderMain();
  if (state.selectedFile && state.selectedFile.path === path) updatePreviewButtons(path);
}

function toggleReviewed(path) {
  const idx = state.userState.reviewed.indexOf(path);
  if (idx >= 0) state.userState.reviewed.splice(idx, 1);
  else state.userState.reviewed.push(path);
  saveUserState();
  renderMain();
  if (state.selectedFile && state.selectedFile.path === path) updatePreviewButtons(path);
}

function updatePreviewButtons(path) {
  const starBtn = document.getElementById("btnPreviewStar");
  const revBtn = document.getElementById("btnPreviewReview");
  const isStar = state.userState.starred.includes(path);
  const isRev = state.userState.reviewed.includes(path);
  starBtn.textContent = isStar ? "★" : "☆";
  starBtn.classList.toggle("starred", isStar);
  revBtn.textContent = isRev ? "✓" : "○";
  revBtn.classList.toggle("reviewed", isRev);
}

function getCourseMap() {
  const map = new Map();
  if (!state.catalog) return map;
  for (const c of state.catalog.courses) map.set(c.code, c);
  return map;
}

function getCoursesForFolder(folderPath) {
  if (!state.catalog) return [];
  const codes = state.catalog.folderMap[folderPath] || [];
  const cmap = getCourseMap();
  const seen = new Set();
  const out = [];
  for (const code of codes) {
    const c = cmap.get(code);
    if (c && !seen.has(c.code)) { seen.add(c.code); out.push(c); }
  }
  return out;
}

function getSemesterStats(semId) {
  const files = state.index.files.filter((f) => f.semester === semId);
  const bytes = files.reduce((acc, f) => acc + f.size, 0);
  const reviewed = files.filter((f) => state.userState.reviewed.includes(f.path)).length;
  return { count: files.length, bytes, reviewed };
}

function renderSidebar() {
  document.querySelectorAll("#hubList [data-hub]").forEach((btn) => {
    btn.classList.toggle("active", state.view === "hub" && state.hubKind === btn.dataset.hub);
  });

  const semList = document.getElementById("semesterList");
  const courseList = document.getElementById("courseList");
  const courseTitle = document.getElementById("courseSectionTitle");

  const visibleSemesters = state.catalog.semesters.filter(
    (s) => state.program === "ALL" || s.program === state.program
  );

  semList.innerHTML = visibleSemesters
    .map((s) => {
      const st = getSemesterStats(s.id);
      const active = state.view === "semester" && state.semesterId === s.id ? "active" : "";
      return `
        <button class="nav-item ${active}" data-sem="${s.id}">
          <span class="nav-item-label">${escapeHtml(s.short)} <span class="nav-item-sub">${escapeHtml(s.label)}</span></span>
          <span class="count-pill">${st.count}</span>
        </button>
      `;
    })
    .join("");

  semList.querySelectorAll("[data-sem]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sem = state.catalog.semesters.find((x) => x.id === btn.dataset.sem);
      state.view = "semester";
      state.hubKind = null;
      state.semesterId = sem.id;
      state.currentFolder = sem.path;
      state.syllabusExpanded = false;
      state.notesExpanded = false;
      renderAll();
    });
  });

  if (state.view === "semester" && state.semesterId) {
    const sem = state.catalog.semesters.find((x) => x.id === state.semesterId);
    const prefix = sem.path + "/";
    const directFolders = state.index.folders.filter((f) => {
      if (!f.startsWith(prefix)) return false;
      const rest = f.slice(prefix.length);
      return rest && !rest.includes("/");
    });

    courseTitle.style.display = "block";
    courseList.innerHTML = directFolders
      .map((fp) => {
        const name = fp.split("/").pop();
        const courses = getCoursesForFolder(fp);
        const primary = courses[0];
        const active =
          state.currentFolder === fp || state.currentFolder.startsWith(fp + "/") ? "active" : "";
        const sub = primary ? `${primary.code} · ${primary.title}` : "";
        return `
          <button class="nav-item ${active}" data-folder="${escapeHtml(fp)}">
            <span class="nav-item-label">
              ${escapeHtml(name)}
              ${sub ? `<span class="nav-item-sub">${escapeHtml(sub)}</span>` : ""}
            </span>
          </button>
        `;
      })
      .join("");

    courseList.querySelectorAll("[data-folder]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.currentFolder = btn.dataset.folder;
        state.syllabusExpanded = false;
        state.notesExpanded = false;
        renderMain();
        renderSidebar();
      });
    });
  } else {
    courseTitle.style.display = "none";
    courseList.innerHTML = "";
  }
}

function getDownloadUrl(file) {
  if (file.driveId) {
    return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(file.driveId)}`;
  }
  return `/api/file?path=${encodeURIComponent(file.path)}&download=1`;
}

function renderFileRowsHtml(files, showSubpath = true) {
  state.currentFilesList = files;
  return files
    .map((f) => {
      const sel = state.selectedFile && state.selectedFile.path === f.path ? "selected" : "";
      const isStar = state.userState.starred.includes(f.path);
      const isRev = state.userState.reviewed.includes(f.path);
      return `
        <div class="file-row ${sel}" data-file="${escapeHtml(f.path)}" draggable="${!state.staticMode}">
          <div class="file-icon">${fileIcon(f.ext)}</div>
          <div class="file-name-wrap">
            <div class="file-name">${escapeHtml(f.name)}</div>
            ${showSubpath ? `<div class="file-subpath">${escapeHtml(f.folder || "Root")}</div>` : ""}
          </div>
          <div class="file-ext">${escapeHtml(f.ext.replace(".", "") || "FILE")}</div>
          <div class="file-size">${formatBytes(f.size)}</div>
          <div class="file-row-actions" onclick="event.stopPropagation()">
            <button class="icon-btn ${isStar ? "starred" : ""}" data-star="${escapeHtml(f.path)}" title="Bookmark">${isStar ? "★" : "☆"}</button>
            <button class="icon-btn ${isRev ? "reviewed" : ""}" data-review="${escapeHtml(f.path)}" title="Mark Reviewed">${isRev ? "✓" : "○"}</button>
            <a class="icon-btn" href="${getDownloadUrl(f)}" target="_blank" rel="noopener" title="Download">⬇</a>
            ${!state.staticMode ? `<button class="icon-btn" data-rename="${escapeHtml(f.path)}" title="Rename">✏️</button>` : ""}
            ${!state.staticMode ? `<button class="icon-btn" data-move="${escapeHtml(f.path)}" title="Move">↪</button>` : ""}
            ${!state.staticMode ? `<button class="icon-btn" data-del-file="${escapeHtml(f.path)}" title="Delete">🗑️</button>` : ""}
            ${!state.staticMode ? `<button class="icon-btn" data-reveal="${escapeHtml(f.path)}" title="Reveal in Explorer">📂</button>` : ""}
          </div>
        </div>
      `;
    })
    .join("");
}

function bindFileRowEvents(container) {
  container.querySelectorAll("[data-file]").forEach((el) => {
    el.addEventListener("click", () => {
      const f = state.index.files.find((x) => x.path === el.dataset.file);
      if (f) openPreview(f);
    });
  });
  container.querySelectorAll("[data-star]").forEach((el) => {
    el.addEventListener("click", () => toggleStar(el.dataset.star));
  });
  container.querySelectorAll("[data-review]").forEach((el) => {
    el.addEventListener("click", () => toggleReviewed(el.dataset.review));
  });
  container.querySelectorAll("[data-reveal]").forEach((el) => {
    el.addEventListener("click", () => {
      fetch(`/api/reveal?path=${encodeURIComponent(el.dataset.reveal)}`, { method: "POST" });
    });
  });
  container.querySelectorAll("[data-move]").forEach((el) => {
    el.addEventListener("click", () => promptMoveFile(el.dataset.move));
  });
  container.querySelectorAll("[data-rename]").forEach((el) => {
    el.addEventListener("click", () => promptRenamePath(el.dataset.rename));
  });
  container.querySelectorAll("[data-del-file]").forEach((el) => {
    el.addEventListener("click", () => promptDeleteFile(el.dataset.delFile));
  });
  container.querySelectorAll("[data-file][draggable='true']").forEach((el) => {
    el.addEventListener("dragstart", (e) => {
      e.dataTransfer.setData("text/portal-path", el.dataset.file);
    });
  });
}

async function promptRenamePath(relPath) {
  const oldName = relPath.split("/").pop();
  const next = prompt(`Rename "${oldName}" to:`, oldName);
  if (!next || !next.trim() || next.trim() === oldName) return;
  const res = await fetch("/api/rename", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: relPath, newName: next.trim() }),
  });
  const data = await res.json();
  if (!res.ok) return alert(data.error || "Rename failed.");
  if (state.selectedFile && state.selectedFile.path === relPath) {
    document.getElementById("previewPane").classList.add("hidden");
    state.selectedFile = null;
  }
  await refreshIndexAndStats();
  renderAll();
}

async function refreshIndexAndStats() {
  const idxRes = await fetch("/api/index");
  state.index = await idxRes.json();
  state.duplicates = null;
  const st = state.index.stats;
  document.getElementById("statsBadge").textContent = `${st.totalFiles.toLocaleString()} files · ${formatBytes(st.totalBytes)}`;
}

async function promptCreateFolder() {
  const name = prompt(`Create new folder inside "${state.currentFolder || "Root"}":`);
  if (!name || !name.trim()) return;
  const res = await fetch("/api/mkdir", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ parent: state.currentFolder, name: name.trim() }),
  });
  const data = await res.json();
  if (!res.ok) return alert(data.error || "Failed to create folder.");
  await refreshIndexAndStats();
  renderAll();
}

async function handleFileUpload(fileList) {
  if (!fileList || !fileList.length) return;
  const btn = document.getElementById("btnUploadFiles");
  if (btn) btn.textContent = `⏳ Uploading (0/${fileList.length})...`;
  for (let i = 0; i < fileList.length; i++) {
    const file = fileList[i];
    if (btn) btn.textContent = `⏳ Uploading (${i + 1}/${fileList.length})...`;
    const url = `/api/upload?folder=${encodeURIComponent(state.currentFolder)}&filename=${encodeURIComponent(file.name)}`;
    const res = await fetch(url, { method: "POST", body: file });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert(`Failed to upload ${file.name}: ${err.error || res.statusText}`);
    }
  }
  await refreshIndexAndStats();
  renderAll();
}

async function promptMoveFile(srcPath) {
  const folderHint = state.currentFolder || "1-1,2/1-1";
  const dest = prompt(
    `Move "${srcPath.split("/").pop()}" to folder path (relative to Study Materials, or empty for Root):`,
    folderHint
  );
  if (dest === null) return;
  const res = await fetch("/api/move", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ src: srcPath, destFolder: dest.trim() }),
  });
  const data = await res.json();
  if (!res.ok) return alert(data.error || "Failed to move file.");
  if (state.selectedFile && state.selectedFile.path === srcPath) {
    document.getElementById("previewPane").classList.add("hidden");
    state.selectedFile = null;
  }
  await refreshIndexAndStats();
  renderAll();
}

async function promptDeleteFile(filePath) {
  if (!confirm(`Permanently delete?\n${filePath}`)) return;
  const res = await fetch("/api/delete-file", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ paths: [filePath] }),
  });
  const data = await res.json();
  if (!res.ok || (data.errors && data.errors.length)) {
    alert((data.errors && data.errors.join("\n")) || "Delete failed.");
  }
  if (state.selectedFile && state.selectedFile.path === filePath) {
    document.getElementById("previewPane").classList.add("hidden");
    state.selectedFile = null;
  }
  await refreshIndexAndStats();
  renderAll();
}

function renderOverview() {
  const stats = state.index.stats;
  const visibleSemesters = state.catalog.semesters.filter(
    (s) => state.program === "ALL" || s.program === state.program
  );

  const cards = visibleSemesters
    .map((s) => {
      const st = getSemesterStats(s.id);
      const pct = st.count ? Math.round((st.reviewed / st.count) * 100) : 0;
      return `
        <div class="semester-card" data-sem="${s.id}">
          <span class="semester-card-badge">${escapeHtml(s.short)}</span>
          <h3>${escapeHtml(s.label)}</h3>
          <p>${st.count.toLocaleString()} files · ${formatBytes(st.bytes)} · ${pct}% reviewed</p>
          <div class="progress-bar-wrap"><div class="progress-bar-fill" style="width:${pct}%"></div></div>
        </div>
      `;
    })
    .join("");

  const pdfFiles = state.catalog.curriculumPdfs
    .map((name) => state.index.files.find((f) => f.path === name))
    .filter(Boolean);

  const main = document.getElementById("mainInner");
  main.innerHTML = `
    <div class="course-banner">
      <div class="course-banner-top">
        <div>
          <div class="course-code-badges">
            <span class="code-badge">BSc (Hons) &amp; MSc</span>
            <span class="credit-badge">${stats.totalFiles.toLocaleString()} Files · ${formatBytes(stats.totalBytes)}</span>
          </div>
          <h2>SUST Oceanography Archive</h2>
        </div>
        <button class="btn btn-primary" id="btnOverviewCatalog">📘 Browse Official Syllabi (${state.catalog.courses.length})</button>
      </div>
    </div>

    <div class="sidebar-section-title" style="margin-left:0;">Curriculum &amp; Syllabus PDFs</div>
    <div class="file-list">${renderFileRowsHtml(pdfFiles, false)}</div>

    <div class="sidebar-section-title" style="margin-left:0;">Semesters (1st Year BSc → Masters)</div>
    <div class="hero-grid">${cards}</div>
  `;

  bindFileRowEvents(main);
  main.querySelectorAll("[data-sem]").forEach((el) => {
    el.addEventListener("click", () => {
      const sem = state.catalog.semesters.find((x) => x.id === el.dataset.sem);
      state.view = "semester";
      state.semesterId = sem.id;
      state.currentFolder = sem.path;
      renderAll();
    });
  });

  document.getElementById("btnOverviewCatalog").addEventListener("click", () => {
    state.view = "catalog";
    renderAll();
  });
}

async function renderHub() {
  const main = document.getElementById("mainInner");

  if (state.hubKind === "exam") {
    const rx = /\b(exam|tt|ques|question|suggestion|qna|mid|final|assignment|viva)\b/i;
    const files = state.index.files.filter((f) => rx.test(f.path));
    main.innerHTML = `
      <div class="course-banner">
        <h2>📝 Exam Prep Hub</h2>
        <div class="brand-sub">${files.length} past questions, TT papers, suggestions &amp; QnA files across all semesters</div>
      </div>
      <div class="file-list">${renderFileRowsHtml(files.slice(0, 400), true)}</div>
    `;
    bindFileRowEvents(main);
    return;
  }

  if (state.hubKind === "books") {
    const rx = /(\/books\/|\bbook\b|edition|textbook|handbook|principles|introduction to)/i;
    const files = state.index.files.filter((f) => f.ext === ".pdf" && (rx.test(f.path) || f.size > 8 * 1024 * 1024));
    main.innerHTML = `
      <div class="course-banner">
        <h2>📚 Textbooks &amp; Reference Library</h2>
        <div class="brand-sub">${files.length} books and major PDF references</div>
      </div>
      <div class="file-list">${renderFileRowsHtml(files.slice(0, 400), true)}</div>
    `;
    bindFileRowEvents(main);
    return;
  }

  if (state.hubKind === "starred") {
    const starredFiles = state.index.files.filter((f) => state.userState.starred.includes(f.path));
    const reviewedFiles = state.index.files.filter((f) => state.userState.reviewed.includes(f.path));
    main.innerHTML = `
      <div class="course-banner">
        <h2>⭐ Starred &amp; Reviewed</h2>
        <div class="brand-sub">${starredFiles.length} bookmarked · ${reviewedFiles.length} reviewed</div>
      </div>
      <div class="sidebar-section-title" style="margin-left:0;">Bookmarked Files</div>
      <div class="file-list">${starredFiles.length ? renderFileRowsHtml(starredFiles, true) : '<div class="empty-state">Click ☆ on any file to bookmark it here.</div>'}</div>
      <div class="sidebar-section-title" style="margin-left:0;">Reviewed Files</div>
      <div class="file-list">${reviewedFiles.length ? renderFileRowsHtml(reviewedFiles, true) : '<div class="empty-state">Click ○ on any file to mark it reviewed.</div>'}</div>
    `;
    bindFileRowEvents(main);
    return;
  }

  if (state.hubKind === "duplicates") {
    main.innerHTML = `<div class="empty-state">Scanning for duplicate files &amp; nested folders...</div>`;
    if (!state.duplicates) {
      const res = await fetch("/api/duplicates");
      state.duplicates = await res.json();
    }
    const d = state.duplicates;
    const allExtras = d.groups.flatMap((g) => g.paths.slice(1));
    main.innerHTML = `
      <div class="course-banner">
        <div class="course-banner-top">
          <div>
            <h2>🧹 Duplicates &amp; Cleanup</h2>
            <div class="brand-sub">${d.groupCount} duplicate file groups · ${allExtras.length} extra files · ${formatBytes(d.totalWastedBytes)} reclaimable</div>
          </div>
          ${
            allExtras.length
              ? `<div style="display:flex;gap:8px;flex-wrap:wrap;">
                  <button class="btn btn-sm btn-ghost" id="btnToggleSelectAllDups">☑ Select All</button>
                  <button class="btn btn-sm btn-ghost" id="btnDeleteSelectedDups">🗑️ Delete Selected Extras</button>
                  <button class="btn btn-sm btn-primary" id="btnDeleteAllDups">🗑️ Delete ALL Extras (${allExtras.length})</button>
                </div>`
              : ""
          }
        </div>
      </div>
      ${
        d.nestedFolders.length
          ? `<div class="course-banner">
              <strong>Nested Duplicate Folders Detected:</strong>
              <ul>${d.nestedFolders.map((nf) => `<li><code>${escapeHtml(nf)}</code> <button class="btn btn-sm btn-ghost" data-reveal="${escapeHtml(nf)}">📂 Open</button></li>`).join("")}</ul>
            </div>`
          : ""
      }
      ${d.groups
        .slice(0, 150)
        .map(
          (g, gi) => `
          <div class="course-banner" style="padding:12px 16px;" data-dup-group="${gi}">
            <div class="course-banner-top">
              <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                <input type="checkbox" class="dup-check" data-gi="${gi}" />
                <strong>${escapeHtml(g.name)}</strong>
              </label>
              <div style="display:flex;align-items:center;gap:8px;">
                <span class="credit-badge">${g.count} copies · ${formatBytes(g.size)} each (${formatBytes(g.wastedBytes)} extra)</span>
                <button class="btn btn-sm btn-primary" data-del-extras="${gi}" title="Keep first copy, delete extras">🗑️ Delete Extras</button>
              </div>
            </div>
            <ul style="margin:8px 0 0;padding-left:18px;font-size:12.5px;color:var(--text-muted);">
              ${g.paths
                .map(
                  (p, pi) => `
                <li style="margin-bottom:4px;">
                  ${pi === 0 ? '<span class="code-badge" style="margin-right:6px;">Keep</span>' : ""}
                  ${escapeHtml(p)}
                  <button class="icon-btn" data-reveal="${escapeHtml(p)}" title="Reveal in Explorer">📂</button>
                  <button class="icon-btn" data-del-one="${escapeHtml(p)}" title="Delete this copy">🗑️</button>
                </li>`
                )
                .join("")}
            </ul>
          </div>
        `
        )
        .join("")}
      ${d.groups.length > 150 ? `<div class="brand-sub" style="margin-top:8px;">Showing first 150 of ${d.groups.length} groups. "Delete ALL Extras" will still clean all ${allExtras.length} extra files.</div>` : ""}
    `;
    const toggleAllBtn = document.getElementById("btnToggleSelectAllDups");
    if (toggleAllBtn) {
      let allChecked = false;
      toggleAllBtn.addEventListener("click", () => {
        allChecked = !allChecked;
        main.querySelectorAll(".dup-check").forEach((cb) => { cb.checked = allChecked; });
        toggleAllBtn.textContent = allChecked ? "☐ Unselect All" : "☑ Select All";
      });
    }
    const delSelBtn = document.getElementById("btnDeleteSelectedDups");
    if (delSelBtn) {
      delSelBtn.addEventListener("click", async () => {
        const selectedExtras = [];
        main.querySelectorAll(".dup-check:checked").forEach((cb) => {
          const g = d.groups[Number(cb.dataset.gi)];
          if (g) selectedExtras.push(...g.paths.slice(1));
        });
        if (!selectedExtras.length) return alert("Select at least one duplicate group first.");
        if (!confirm(`Permanently delete ${selectedExtras.length} extra files from the selected groups (keeping the 1st copy of each)?`)) return;
        await deleteDuplicatePaths(selectedExtras);
      });
    }
    const delAllBtn = document.getElementById("btnDeleteAllDups");
    if (delAllBtn) {
      delAllBtn.addEventListener("click", async () => {
        if (!confirm(`Permanently delete ALL ${allExtras.length} extra duplicate files (${formatBytes(d.totalWastedBytes)}), keeping the 1st copy of each group?`)) return;
        await deleteDuplicatePaths(allExtras);
      });
    }
    main.querySelectorAll("[data-reveal]").forEach((el) => {
      el.addEventListener("click", () => {
        fetch(`/api/reveal?path=${encodeURIComponent(el.dataset.reveal)}`, { method: "POST" });
      });
    });
    main.querySelectorAll("[data-del-one]").forEach((el) => {
      el.addEventListener("click", async () => {
        const p = el.dataset.delOne;
        if (!confirm(`Permanently delete?\n${p}`)) return;
        await deleteDuplicatePaths([p]);
      });
    });
    main.querySelectorAll("[data-del-extras]").forEach((el) => {
      el.addEventListener("click", async () => {
        const g = d.groups[Number(el.dataset.delExtras)];
        const extras = g.paths.slice(1);
        if (!confirm(`Keep:\n${g.paths[0]}\n\nPermanently delete ${extras.length} extra copy(s)?`)) return;
        await deleteDuplicatePaths(extras);
      });
    });
  }
}

async function deleteDuplicatePaths(paths) {
  const res = await fetch("/api/delete-file", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ paths }),
  });
  const data = await res.json();
  if (data.stats) {
    document.getElementById("statsBadge").textContent = `${data.stats.totalFiles.toLocaleString()} files · ${formatBytes(data.stats.totalBytes)}`;
  }
  const idxRes = await fetch("/api/index");
  state.index = await idxRes.json();
  state.duplicates = null;
  renderHub();
}

function renderCatalogView() {
  const q = state.searchQuery.trim().toLowerCase();
  const courses = state.catalog.courses.filter((c) => {
    if (state.program !== "ALL" && c.program !== state.program) return false;
    if (!q) return true;
    return (
      c.code.toLowerCase().includes(q) ||
      c.title.toLowerCase().includes(q) ||
      c.syllabus.toLowerCase().includes(q)
    );
  });

  const main = document.getElementById("mainInner");
  main.innerHTML = `
    <div class="toolbar">
      <h2 style="margin:0;">Official Course &amp; Syllabus Catalog (${courses.length})</h2>
      <button class="btn btn-ghost" id="btnBackOverview">← Back to Overview</button>
    </div>
    ${courses
      .map(
        (c) => `
        <div class="course-banner">
          <div class="course-banner-top">
            <div>
              <div class="course-code-badges">
                <span class="code-badge">${escapeHtml(c.code)}</span>
                <span class="credit-badge">${c.credits} Credits</span>
                <span class="pill">${escapeHtml(c.program)} · ${escapeHtml(c.semester)}</span>
                <span class="pill">${escapeHtml(c.source)}</span>
              </div>
              <h2 style="font-size:16px;">${escapeHtml(c.title)}</h2>
            </div>
            <button class="btn btn-sm btn-ghost toggle-syl">Show Syllabus</button>
          </div>
          <div class="syllabus-drawer" style="display:none;">${escapeHtml(c.syllabus)}</div>
        </div>
      `
      )
      .join("")}
  `;

  document.getElementById("btnBackOverview").addEventListener("click", () => {
    state.view = "overview";
    renderAll();
  });

  main.querySelectorAll(".toggle-syl").forEach((btn) => {
    btn.addEventListener("click", () => {
      const drawer = btn.closest(".course-banner").querySelector(".syllabus-drawer");
      const open = drawer.style.display !== "none";
      drawer.style.display = open ? "none" : "block";
      btn.textContent = open ? "Show Syllabus" : "Hide Syllabus";
    });
  });
}

function renderSemesterOrSearch() {
  const isSearch = state.view === "search" && state.searchQuery.trim().length > 0;
  const q = state.searchQuery.trim().toLowerCase();

  let matchedCourses = [];
  let childFolders = [];
  let files = [];

  if (isSearch) {
    files = state.index.files.filter(
      (f) => f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q)
    );
    matchedCourses = state.catalog.courses.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.syllabus.toLowerCase().includes(q)
    );
  } else {
    const folder = state.currentFolder;
    const prefix = folder ? folder + "/" : "";
    childFolders = state.index.folders.filter((f) => {
      if (!f.startsWith(prefix)) return false;
      const rest = f.slice(prefix.length);
      return rest && !rest.includes("/");
    });
    files = state.index.files.filter((f) => f.folder === folder);
    matchedCourses = getCoursesForFolder(folder);
  }

  const filterFn = TYPE_GROUPS[state.typeFilter] || TYPE_GROUPS.ALL;
  files = files.filter(filterFn);

  if (state.sortBy === "size") files.sort((a, b) => b.size - a.size);
  else if (state.sortBy === "type") files.sort((a, b) => a.ext.localeCompare(b.ext) || a.name.localeCompare(b.name));
  else files.sort((a, b) => a.name.localeCompare(b.name));

  const primaryCourse = matchedCourses[0];
  const noteKey = state.currentFolder || "general";
  const existingNote = state.userState.notes[noteKey] || "";

  let bannerHtml = "";
  if (!isSearch && primaryCourse) {
    const allCodes = matchedCourses.map((c) => `<span class="code-badge">${escapeHtml(c.code)}</span>`).join("");
    const syllabusCombined = matchedCourses
      .map((c) => `[${c.code} — ${c.title} (${c.credits} cr, ${c.source})]\n${c.syllabus}`)
      .join("\n\n" + "─".repeat(40) + "\n\n");

    const courseFiles = state.index.files.filter(
      (f) => f.folder === state.currentFolder || f.folder.startsWith(state.currentFolder + "/")
    );
    const revCount = courseFiles.filter((f) => state.userState.reviewed.includes(f.path)).length;
    const revPct = courseFiles.length ? Math.round((revCount / courseFiles.length) * 100) : 0;

    // Chapter folders & checklist
    const chapterFolders = childFolders.filter((fp) => /^\d{2}\s*-/.test(fp.split("/").pop()));
    const checkedTopics = (state.userState.checklist && state.userState.checklist[noteKey]) || [];
    const checklistHtml = chapterFolders.length
      ? chapterFolders
          .map((fp) => {
            const cname = fp.split("/").pop();
            const hasFiles = state.index.files.some((f) => f.folder === fp || f.folder.startsWith(fp + "/"));
            const isChecked = checkedTopics.includes(cname);
            return `
              <label class="checklist-item">
                <input type="checkbox" class="topic-chk" data-topic="${escapeHtml(cname)}" ${isChecked ? "checked" : ""} />
                <span>${escapeHtml(cname)}</span>
                <span class="count-pill">${hasFiles ? "Has materials" : "Empty"}</span>
              </label>
            `;
          })
          .join("")
      : `<div class="brand-sub">No numbered chapters in this folder.</div>`;

    // Recommended books matcher
    const recBooks = matchedCourses.flatMap((c) => c.recommendedBooks || []);
    const refBooksFolder = `${state.currentFolder}/Reference Books`;
    const refFiles = state.index.files.filter((f) => f.folder === refBooksFolder);
    const booksHtml = recBooks.length
      ? recBooks
          .map((b) => {
            const words = b.toLowerCase().match(/[a-z]{4,}/g) || [];
            const matchFile = refFiles.find((rf) => {
              const rn = rf.name.toLowerCase();
              return words.filter((w) => !["edition", "press", "oxford", "cambridge", "wiley", "pearson", "introduction", "oceanography", "marine"].includes(w)).some((w) => rn.includes(w));
            });
            return `
              <div class="book-match">
                <span>${escapeHtml(b)}</span>
                ${
                  matchFile
                    ? `<button class="btn btn-sm btn-ghost open-rec-book" data-file="${escapeHtml(matchFile.path)}" style="color:var(--green);">✓ In Library</button>`
                    : `<span class="count-pill">○ Missing</span>`
                }
              </div>
            `;
          })
          .join("")
      : `<div class="brand-sub">No recommended book list found in syllabus text.</div>`;

    bannerHtml = `
      <div class="course-banner">
        <div class="course-banner-top">
          <div>
            <div class="course-code-badges">
              ${allCodes}
              <span class="credit-badge">${primaryCourse.credits} Credits</span>
              <span class="pill">${revCount}/${courseFiles.length} reviewed (${revPct}%)</span>
            </div>
            <h2>${escapeHtml(primaryCourse.title)}</h2>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="btn btn-sm btn-ghost" id="btnToggleChecklist">✅ Checklist (${checkedTopics.length}/${chapterFolders.length})</button>
            <button class="btn btn-sm btn-ghost" id="btnToggleBooks">📚 Books (${recBooks.length})</button>
            <button class="btn btn-sm btn-ghost" id="btnToggleNotes">📝 Notes ${existingNote ? "•" : ""}</button>
            <button class="btn btn-sm btn-primary" id="btnToggleSyllabus">
              ${state.syllabusExpanded ? "Hide Syllabus ▲" : "📘 Syllabus ▼"}
            </button>
          </div>
        </div>
        <div class="progress-bar-wrap"><div class="progress-bar-fill" style="width:${revPct}%"></div></div>
        <div class="syllabus-drawer" style="display:${state.syllabusExpanded ? "block" : "none"};">${escapeHtml(syllabusCombined)}</div>
        <div class="notes-drawer" style="display:${state.checklistExpanded ? "block" : "none"};">${checklistHtml}</div>
        <div class="notes-drawer" style="display:${state.booksExpanded ? "block" : "none"};">${booksHtml}</div>
        <div class="notes-drawer" style="display:${state.notesExpanded ? "block" : "none"};">
          <textarea class="notes-textarea" id="courseNoteInput" placeholder="Write your personal study notes for this course...">${escapeHtml(existingNote)}</textarea>
          <div style="margin-top:6px;display:flex;justify-content:flex-end;gap:8px;align-items:center;">
            <span class="brand-sub" id="noteSavedMsg"></span>
            <button class="btn btn-sm btn-primary" id="btnSaveNote">Save Note</button>
          </div>
        </div>
      </div>
    `;
  } else if (isSearch) {
    bannerHtml = `
      <div class="course-banner">
        <div class="course-banner-top">
          <div>
            <h2>Search results for "${escapeHtml(state.searchQuery)}"</h2>
            <div class="brand-sub">${files.length.toLocaleString()} filename matches · ${state.ftsResults.length} inside-content matches · ${matchedCourses.length} syllabus matches</div>
          </div>
        </div>
      </div>
    `;
  }

  let ftsHtml = "";
  if (isSearch && state.ftsResults.length > 0) {
    ftsHtml = `
      <div class="sidebar-section-title" style="margin-left:0;">Inside File Contents (PDF / PPTX / DOCX / Code)</div>
      <div class="file-list">
        ${state.ftsResults
          .map(
            (r) => `
          <div class="file-row" data-file="${escapeHtml(r.path)}">
            <div class="file-icon">🔎</div>
            <div class="file-name-wrap">
              <div class="file-name">${escapeHtml(r.name)}</div>
              <div class="file-subpath">${r.snippet}</div>
            </div>
            <div class="file-ext">MATCH</div>
            <div class="file-size"></div>
            <div class="file-row-actions"></div>
          </div>
        `
          )
          .join("")}
      </div>
    `;
  }

  let crumbsHtml = "";
  if (!isSearch) {
    const parts = state.currentFolder.split("/").filter(Boolean);
    let acc = "";
    crumbsHtml = `<button class="crumb" data-crumb="">Home</button>`;
    for (const p of parts) {
      acc = acc ? `${acc}/${p}` : p;
      crumbsHtml += `<span class="crumb-sep">/</span><button class="crumb" data-crumb="${escapeHtml(acc)}">${escapeHtml(p)}</button>`;
    }
  }

  const filterPills = ["ALL", "PDF", "SLIDES", "DOCS", "CODE", "GIS", "IMAGES", "STARRED"]
    .map(
      (k) => `<button class="pill ${state.typeFilter === k ? "active" : ""}" data-filter="${k}">${k}</button>`
    )
    .join("");

  const folderRows = childFolders
    .map((fp) => {
      const name = fp.split("/").pop();
      const courses = getCoursesForFolder(fp);
      const count = state.index.files.filter(
        (f) => f.folder === fp || f.folder.startsWith(fp + "/")
      ).length;
      const sub = courses[0]
        ? `${courses[0].code} · ${courses[0].title}`
        : count === 0
          ? "Empty folder"
          : `${count} file${count === 1 ? "" : "s"}`;
      return `
        <div class="file-row" data-open-folder="${escapeHtml(fp)}">
          <div class="file-icon">${name === "Reference Books" ? "📚" : "📁"}</div>
          <div class="file-name-wrap">
            <div class="file-name">${escapeHtml(name)}</div>
            <div class="file-subpath">${escapeHtml(sub)}</div>
          </div>
          <div class="file-ext">DIR</div>
          <div class="file-size">${count}</div>
          <div class="file-row-actions"></div>
        </div>
      `;
    })
    .join("");

  const maxDisplay = isSearch ? 250 : 1000;
  const shownFiles = files.slice(0, maxDisplay);

  const main = document.getElementById("mainInner");
  main.innerHTML = `
    ${bannerHtml}
    ${ftsHtml}
    <div class="toolbar">
      <div class="breadcrumbs">${crumbsHtml}</div>
      <div class="filter-pills">
        ${
          !isSearch && !state.staticMode
            ? `<button class="btn btn-sm btn-ghost" id="btnNewFolder">📁+ New Folder</button>
               <button class="btn btn-sm btn-primary" id="btnUploadFiles">⬆ Upload</button>
               <input type="file" id="uploadFileInput" multiple style="display:none;" />`
            : ""
        }
        ${filterPills}
        <select class="sort-select" id="sortSelect">
          <option value="name" ${state.sortBy === "name" ? "selected" : ""}>Sort: Name</option>
          <option value="size" ${state.sortBy === "size" ? "selected" : ""}>Sort: Size</option>
          <option value="type" ${state.sortBy === "type" ? "selected" : ""}>Sort: Type</option>
        </select>
      </div>
    </div>
    <div class="file-list">
      ${folderRows}${renderFileRowsHtml(shownFiles, isSearch)}
      ${!folderRows && !shownFiles.length ? `<div class="empty-state">This chapter is empty — use <strong>⬆ Upload</strong> above or <strong>↪ Move</strong> on any file to organize materials here.</div>` : ""}
    </div>
  `;

  bindFileRowEvents(main);

  const sylBtn = document.getElementById("btnToggleSyllabus");
  if (sylBtn) {
    sylBtn.addEventListener("click", () => { state.syllabusExpanded = !state.syllabusExpanded; renderMain(); });
  }
  const notesBtn = document.getElementById("btnToggleNotes");
  if (notesBtn) {
    notesBtn.addEventListener("click", () => { state.notesExpanded = !state.notesExpanded; renderMain(); });
  }
  const chkBtn = document.getElementById("btnToggleChecklist");
  if (chkBtn) {
    chkBtn.addEventListener("click", () => { state.checklistExpanded = !state.checklistExpanded; renderMain(); });
  }
  const booksBtn = document.getElementById("btnToggleBooks");
  if (booksBtn) {
    booksBtn.addEventListener("click", () => { state.booksExpanded = !state.booksExpanded; renderMain(); });
  }
  main.querySelectorAll(".topic-chk").forEach((cb) => {
    cb.addEventListener("change", async () => {
      if (!state.userState.checklist) state.userState.checklist = {};
      const arr = new Set(state.userState.checklist[noteKey] || []);
      if (cb.checked) arr.add(cb.dataset.topic);
      else arr.delete(cb.dataset.topic);
      state.userState.checklist[noteKey] = Array.from(arr);
      await saveUserState();
      renderMain();
    });
  });
  main.querySelectorAll(".open-rec-book").forEach((btn) => {
    btn.addEventListener("click", () => {
      const f = state.index.files.find((x) => x.path === btn.dataset.file);
      if (f) openPreview(f);
    });
  });
  const saveNoteBtn = document.getElementById("btnSaveNote");
  if (saveNoteBtn) {
    saveNoteBtn.addEventListener("click", async () => {
      state.userState.notes[noteKey] = document.getElementById("courseNoteInput").value;
      await saveUserState();
      document.getElementById("noteSavedMsg").textContent = "Saved!";
    });
  }

  main.querySelectorAll("[data-crumb]").forEach((el) => {
    el.addEventListener("click", () => {
      if (!el.dataset.crumb) state.view = "overview";
      else state.currentFolder = el.dataset.crumb;
      renderAll();
    });
  });

  main.querySelectorAll("[data-filter]").forEach((el) => {
    el.addEventListener("click", () => { state.typeFilter = el.dataset.filter; renderMain(); });
  });

  document.getElementById("sortSelect").addEventListener("change", (e) => {
    state.sortBy = e.target.value;
    renderMain();
  });

  const newFolderBtn = document.getElementById("btnNewFolder");
  if (newFolderBtn) newFolderBtn.addEventListener("click", promptCreateFolder);
  const uploadBtn = document.getElementById("btnUploadFiles");
  const uploadInput = document.getElementById("uploadFileInput");
  if (uploadBtn && uploadInput) {
    uploadBtn.addEventListener("click", () => uploadInput.click());
    uploadInput.addEventListener("change", () => handleFileUpload(uploadInput.files));
  }

  main.querySelectorAll("[data-open-folder]").forEach((el) => {
    el.addEventListener("click", () => {
      state.currentFolder = el.dataset.openFolder;
      state.syllabusExpanded = false;
      state.notesExpanded = false;
      renderMain();
      renderSidebar();
    });
    if (!state.staticMode) {
      el.addEventListener("dragover", (e) => { e.preventDefault(); el.classList.add("drop-highlight"); });
      el.addEventListener("dragleave", () => el.classList.remove("drop-highlight"));
      el.addEventListener("drop", async (e) => {
        e.preventDefault();
        el.classList.remove("drop-highlight");
        const destFolder = el.dataset.openFolder;
        const srcPath = e.dataTransfer.getData("text/portal-path");
        if (srcPath) {
          const res = await fetch("/api/move", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ src: srcPath, destFolder }),
          });
          if (res.ok) { await refreshIndexAndStats(); renderAll(); }
        } else if (e.dataTransfer.files && e.dataTransfer.files.length) {
          const prev = state.currentFolder;
          state.currentFolder = destFolder;
          await handleFileUpload(e.dataTransfer.files);
          state.currentFolder = prev;
          renderAll();
        }
      });
    }
  });

  const fileListEl = main.querySelector(".file-list");
  if (fileListEl && !state.staticMode && !isSearch) {
    fileListEl.addEventListener("dragover", (e) => {
      if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); fileListEl.classList.add("drop-highlight"); }
    });
    fileListEl.addEventListener("dragleave", () => fileListEl.classList.remove("drop-highlight"));
    fileListEl.addEventListener("drop", async (e) => {
      if (e.dataTransfer.files && e.dataTransfer.files.length && !e.dataTransfer.getData("text/portal-path")) {
        e.preventDefault();
        fileListEl.classList.remove("drop-highlight");
        await handleFileUpload(e.dataTransfer.files);
      }
    });
  }
}

function renderGisPreview(body, data) {
  body.innerHTML = `
    <div class="brand-sub" style="margin-bottom:8px;">
      ${data.featureCount} geographic features${data.truncated ? " (showing first 1,500)" : ""}
    </div>
    <div id="gisMap"></div>
  `;

  if (typeof L !== "undefined") {
    const map = L.map("gisMap").setView([22.3, 91.8], 7);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap",
    }).addTo(map);
    const layer = L.geoJSON(data.geojson, {
      style: { color: "#38bdf8", weight: 2, fillOpacity: 0.25 },
      pointToLayer: (_, latlng) => L.circleMarker(latlng, { radius: 5, color: "#38bdf8" }),
      onEachFeature: (feat, lyr) => {
        if (feat.properties) {
          const rows = Object.entries(feat.properties)
            .slice(0, 8)
            .map(([k, v]) => `<b>${escapeHtml(k)}:</b> ${escapeHtml(v)}`)
            .join("<br>");
          if (rows) lyr.bindPopup(rows);
        }
      },
    }).addTo(map);
    try {
      const bounds = layer.getBounds();
      if (bounds.isValid()) map.fitBounds(bounds, { padding: [20, 20] });
    } catch {}
  } else {
    document.getElementById("gisMap").innerHTML =
      `<div class="empty-state">Offline mode: ${data.featureCount} features loaded. Download file to view in QGIS/ArcGIS.</div>`;
  }
}

async function openPreview(file) {
  state.selectedFile = file;
  const pane = document.getElementById("previewPane");
  const body = document.getElementById("previewBody");
  pane.classList.remove("hidden");

  document.getElementById("previewFilename").textContent = file.name;
  document.getElementById("previewMeta").textContent = `${file.path} · ${formatBytes(file.size)}`;
  const dl = document.getElementById("btnDownload");
  dl.href = getDownloadUrl(file);
  if (file.driveId) dl.target = "_blank";
  const revealBtn = document.getElementById("btnReveal");
  const renameBtn = document.getElementById("btnPreviewRename");
  const moveBtn = document.getElementById("btnPreviewMove");
  const delBtn = document.getElementById("btnPreviewDelete");
  revealBtn.style.display = state.staticMode ? "none" : "inline-flex";
  renameBtn.style.display = state.staticMode ? "none" : "inline-flex";
  moveBtn.style.display = state.staticMode ? "none" : "inline-flex";
  delBtn.style.display = state.staticMode ? "none" : "inline-flex";
  revealBtn.onclick = () => {
    fetch(`/api/reveal?path=${encodeURIComponent(file.path)}`, { method: "POST" });
  };
  renameBtn.onclick = () => promptRenamePath(file.path);
  moveBtn.onclick = () => promptMoveFile(file.path);
  delBtn.onclick = () => promptDeleteFile(file.path);
  document.getElementById("btnPreviewStar").onclick = () => toggleStar(file.path);
  document.getElementById("btnPreviewReview").onclick = () => toggleReviewed(file.path);
  updatePreviewButtons(file.path);

  if (file.driveId) {
    const drivePreviewUrl = `https://drive.google.com/file/d/${encodeURIComponent(file.driveId)}/preview`;
    body.innerHTML = `<iframe src="${drivePreviewUrl}" title="${escapeHtml(file.name)}" allow="autoplay"></iframe>`;
    return;
  }

  body.innerHTML = `<div class="empty-state">Loading preview...</div>`;

  try {
    const res = await fetch(`/api/preview?path=${encodeURIComponent(file.path)}`);
    const data = await res.json();

    if (data.kind === "pdf") {
      body.innerHTML = `<iframe src="${data.url}#view=FitH" title="${escapeHtml(file.name)}"></iframe>`;
    } else if (data.kind === "image") {
      body.innerHTML = `<div class="preview-image-wrap"><img src="${data.url}" alt="${escapeHtml(file.name)}" /></div>`;
    } else if (data.kind === "geojson") {
      renderGisPreview(body, data);
    } else if (data.kind === "text") {
      body.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <span class="brand-sub">${data.truncated ? "Showing first 512 KB" : escapeHtml(data.ext || "text")}</span>
          <button class="btn btn-sm btn-ghost" id="btnCopyCode">📋 Copy</button>
        </div>
        <pre class="code-preview">${highlightCode(data.text, data.ext || "")}</pre>
      `;
      document.getElementById("btnCopyCode").onclick = () => {
        navigator.clipboard.writeText(data.text);
        document.getElementById("btnCopyCode").textContent = "✓ Copied";
      };
    } else if (data.kind === "document") {
      body.innerHTML = data.paragraphs.map((p) => `<div class="doc-card">${escapeHtml(p)}</div>`).join("") ||
        `<div class="empty-state">No readable text found.</div>`;
    } else if (data.kind === "slides") {
      body.innerHTML = data.slides
        .map((s) => `
          <div class="slide-card">
            <div class="slide-num">Slide ${s.slide} of ${data.totalSlides}</div>
            <div>${s.lines.map((l) => `<div>${escapeHtml(l)}</div>`).join("") || "<em>(No text on slide)</em>"}</div>
          </div>
        `).join("");
    } else if (data.kind === "spreadsheet") {
      body.innerHTML = data.sheets
        .map((sh) => `
          <div class="slide-num" style="margin-bottom:6px;">Sheet: ${escapeHtml(sh.name)}</div>
          <div class="sheet-table-wrap"><table class="sheet-table">${sh.rows.map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`).join("")}</table></div>
        `).join("");
    } else if (data.kind === "notebook") {
      body.innerHTML = data.cells
        .map((c) => `
          <div class="nb-cell">
            <div class="slide-num">${escapeHtml(c.type)}</div>
            <pre class="code-preview">${highlightCode(c.source, ".py")}</pre>
          </div>
        `).join("");
    } else {
      body.innerHTML = `
        <div class="empty-state">
          <div style="font-size:40px;margin-bottom:10px;">${fileIcon(file.ext)}</div>
          <p>Direct preview is not available for <strong>${escapeHtml(file.ext || "this")}</strong>.</p>
          <p>Use <strong>Download</strong> or <strong>📂</strong> above to open it locally.</p>
        </div>
      `;
    }
  } catch (err) {
    body.innerHTML = `<div class="empty-state">Failed to load preview: ${escapeHtml(err.message)}</div>`;
  }
}

function renderMain() {
  if (state.view === "overview") renderOverview();
  else if (state.view === "catalog") renderCatalogView();
  else if (state.view === "hub") renderHub();
  else renderSemesterOrSearch();
}

function renderAll() {
  renderSidebar();
  renderMain();
}

async function pollPrecacheStatus() {
  const res = await fetch("/api/precache-pptx/status");
  const st = await res.json();
  const label = document.getElementById("pptxBtnLabel");
  if (st.running) {
    label.textContent = `Slides ${st.processed}/${st.total}`;
    setTimeout(pollPrecacheStatus, 2000);
  } else if (st.total > 0) {
    label.textContent = `Slides Ready (${st.total})`;
  } else {
    label.textContent = "Pre-cache Slides";
  }
}

async function pollFtsStatus() {
  const res = await fetch("/api/fts/status");
  const st = await res.json();
  const label = document.getElementById("ftsBtnLabel");
  if (st.running) {
    label.textContent = `Indexing ${st.processed}/${st.total}`;
    setTimeout(pollFtsStatus, 1500);
  } else if (st.indexedCount > 0) {
    label.textContent = `Indexed (${st.indexedCount})`;
  } else {
    label.textContent = "Index Content";
  }
}

async function init() {
  const savedTheme = localStorage.getItem("ocg_theme") || "dark";
  document.documentElement.setAttribute("data-theme", savedTheme);
  document.getElementById("btnTheme").textContent = savedTheme === "dark" ? "☀️ Light" : "🌙 Dark";

  try {
    const [catRes, idxRes, ustRes] = await Promise.all([
      fetch("/api/catalog"),
      fetch("/api/index"),
      fetch("/api/user-state"),
    ]);
    if (!catRes.ok || !idxRes.ok) throw new Error("Static fallback");
    state.catalog = await catRes.json();
    state.index = await idxRes.json();
    state.userState = await ustRes.json();
  } catch {
    state.staticMode = true;
    const [catRes, idxRes] = await Promise.all([
      fetch("data/catalog.json"),
      fetch("data/drive_index.json"),
    ]);
    state.catalog = await catRes.json();
    state.index = await idxRes.json();
    try {
      const saved = localStorage.getItem("ocg_user_state");
      if (saved) state.userState = JSON.parse(saved);
    } catch {}
    document.getElementById("btnFtsIndex").style.display = "none";
    document.getElementById("btnRescan").style.display = "none";
  }

  const st = state.index.stats;
  document.getElementById("statsBadge").textContent = `${st.totalFiles.toLocaleString()} files · ${formatBytes(st.totalBytes)}${state.staticMode ? " · Drive" : ""}`;
  document.getElementById("starredCount").textContent =
    state.userState.starred.length + state.userState.reviewed.length;

  if (!state.staticMode) {
    pollFtsStatus();
    pollPrecacheStatus();
  }

  document.getElementById("brandHome").addEventListener("click", () => {
    state.view = "overview";
    state.hubKind = null;
    state.semesterId = null;
    renderAll();
  });

  document.querySelectorAll("#hubList [data-hub]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.view = "hub";
      state.hubKind = btn.dataset.hub;
      state.semesterId = null;
      renderAll();
    });
  });

  document.getElementById("btnCatalog").addEventListener("click", () => {
    state.view = "catalog";
    state.hubKind = null;
    renderAll();
  });

  document.getElementById("btnFtsIndex").addEventListener("click", async () => {
    await fetch("/api/fts/rebuild", { method: "POST" });
    pollFtsStatus();
  });

  document.getElementById("btnPrecachePptx").addEventListener("click", async () => {
    await fetch("/api/precache-pptx", { method: "POST" });
    pollPrecacheStatus();
  });

  document.getElementById("btnTheme").addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme");
    const next = cur === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("ocg_theme", next);
    document.getElementById("btnTheme").textContent = next === "dark" ? "☀️ Light" : "🌙 Dark";
  });

  document.getElementById("btnRescan").addEventListener("click", async () => {
    const btn = document.getElementById("btnRescan");
    btn.textContent = "⏳ Scanning...";
    await fetch("/api/rescan", { method: "POST" });
    const idxRes2 = await fetch("/api/index");
    state.index = await idxRes2.json();
    state.duplicates = null;
    const st2 = state.index.stats;
    document.getElementById("statsBadge").textContent = `${st2.totalFiles.toLocaleString()} files · ${formatBytes(st2.totalBytes)}`;
    btn.textContent = "🔄 Rescan";
    renderAll();
  });

  document.getElementById("btnClosePreview").addEventListener("click", () => {
    document.getElementById("previewPane").classList.add("hidden");
    state.selectedFile = null;
  });

  document.getElementById("programTabs").querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll("#programTabs .tab").forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      state.program = tab.dataset.program;
      renderAll();
    });
  });

  const searchInput = document.getElementById("searchInput");
  let timer = null;
  searchInput.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      state.searchQuery = searchInput.value;
      const q = state.searchQuery.trim();
      if (q) {
        if (state.view !== "catalog") state.view = "search";
        if (q.length >= 2) {
          const ftsRes = await fetch(`/api/fts?q=${encodeURIComponent(q)}`);
          const ftsData = await ftsRes.json();
          state.ftsResults = ftsData.results || [];
        } else {
          state.ftsResults = [];
        }
      } else {
        state.ftsResults = [];
        if (state.view === "search") {
          state.view = state.semesterId ? "semester" : "overview";
        }
      }
      renderMain();
    }, 180);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && document.activeElement !== searchInput) {
      e.preventDefault();
      searchInput.focus();
    } else if (e.key === "Escape") {
      document.getElementById("previewPane").classList.add("hidden");
    } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && state.selectedFile && state.currentFilesList.length) {
      if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
      e.preventDefault();
      const idx = state.currentFilesList.findIndex((f) => f.path === state.selectedFile.path);
      if (idx === -1) return;
      const nextIdx = e.key === "ArrowDown" ? Math.min(idx + 1, state.currentFilesList.length - 1) : Math.max(idx - 1, 0);
      if (nextIdx !== idx) openPreview(state.currentFilesList[nextIdx]);
    }
  });

  renderAll();
}

init();
