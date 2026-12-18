(() => {
  const cfg = window.GALLERY_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const supabaseReady = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY &&
    !cfg.SUPABASE_URL.includes("YOUR-PROJECT") && !cfg.SUPABASE_ANON_KEY.includes("YOUR_"));
  const db = supabaseReady ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY) : null;
  let folders = [], photos = [], currentFolder = null, editingFolder = null, activePhoto = null, isAdmin = false;
  const bucket = "gallery-photos";

  $("siteTitle").textContent = cfg.SITE_TITLE || "My Gallery";
  $("footerTitle").textContent = cfg.SITE_TITLE || "My Gallery";
  document.title = (cfg.SITE_TITLE || "My Gallery") + " — Photo Gallery";

  const toast = (msg) => {
    $("toast").textContent = msg; $("toast").classList.add("show");
    setTimeout(() => $("toast").classList.remove("show"), 2600);
  };
  const escapeHtml = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const safeFileName = (s) => String(s || "photo").replace(/[^\w.-]+/g, "_").slice(0,90);
  const fileUrl = (path) => {
    const { data } = db.storage.from(bucket).getPublicUrl(path);
    return data.publicUrl;
  };
  const setAdmin = (value) => {
    isAdmin = value;
    ["newFolderBtn","uploadBtn","logoutBtn"].forEach(id => $(id).classList.toggle("hidden", !value));
    $("loginOpen").classList.toggle("hidden", value);
    render();
  };

  async function load() {
    if (!db) {
      $("emptyState").classList.remove("hidden");
      $("emptyState").querySelector("h3").textContent = "Finish the setup";
      $("emptyState").querySelector("p").textContent = "Add your Supabase URL and anon key to config.js, then publish the site.";
      $("photoCount").textContent = "0";
      return;
    }
    const { data: sessionData } = await db.auth.getSession();
    setAdmin(!!sessionData.session);
    const [f, p] = await Promise.all([
      db.from("folders").select("*").order("created_at", {ascending:false}),
      db.from("photos").select("*").order("created_at", {ascending:false})
    ]);
    if (f.error || p.error) {
      console.error(f.error || p.error);
      toast("Could not load gallery. Check the Supabase SQL setup.");
      return;
    }
    folders = f.data || []; photos = p.data || []; render();
  }

  function render() {
    $("photoCount").textContent = photos.length;
    $("folderCount").textContent = folders.length ? `${folders.length} album${folders.length===1?"":"s"}` : "";
    $("folderSection").classList.toggle("hidden", !!currentFolder && !folders.some(f=>f.id===currentFolder));
    const folder = folders.find(f=>f.id===currentFolder);
    $("photosHeading").textContent = folder ? folder.name : "All photos";
    $("pageHeading").textContent = folder ? folder.name : "Explore the gallery.";
    $("breadcrumbs").innerHTML = `<button class="crumb ${!folder?"active":""}" data-home>All photos</button>` +
      (folder ? `<span class="crumb active">${escapeHtml(folder.name)}</span>` : "");
    $("breadcrumbs").querySelector("[data-home]").onclick = () => { currentFolder=null; render(); };
    const query = $("searchInput").value.trim().toLowerCase();
    const visibleFolders = folders.filter(f => (!query || f.name.toLowerCase().includes(query)) && !currentFolder);
    $("folderGrid").innerHTML = visibleFolders.map(f => {
      const first = photos.find(p=>p.folder_id===f.id);
      const count = photos.filter(p=>p.folder_id===f.id).length;
      return `<div class="folder-card" data-folder="${f.id}">
        <div class="folder-thumb">${first ? `<img src="${fileUrl(first.storage_path)}" alt="">` : "▰"}</div>
        <div class="folder-info"><strong>${escapeHtml(f.name)}</strong><span>${count} photo${count===1?"":"s"}</span></div>
        ${isAdmin?`<button class="folder-menu" data-menu="${f.id}" aria-label="Folder options">⋯</button>`:""}
      </div>`;
    }).join("");
    $("folderGrid").querySelectorAll("[data-folder]").forEach(el => el.addEventListener("click", e => {
      if (e.target.closest("[data-menu]")) return;
      currentFolder=el.dataset.folder; render();
    }));
    $("folderGrid").querySelectorAll("[data-menu]").forEach(el => el.addEventListener("click", async e => {
      e.stopPropagation(); const f=folders.find(x=>x.id===el.dataset.menu); if(!f)return;
      const action=prompt(`Folder: ${f.name}\nType R to rename or D to delete:`);
      if(action?.toLowerCase()==="r"){editingFolder=f; $("folderName").value=f.name; $("folderDialogTitle").textContent="Rename folder"; $("folderDialog").showModal();}
      if(action?.toLowerCase()==="d" && confirm(`Delete "${f.name}" and its photos?`)) await deleteFolder(f);
    }));
    const visiblePhotos = photos.filter(p => (!currentFolder || p.folder_id===currentFolder) &&
      (!query || p.name.toLowerCase().includes(query)));
    $("visibleCount").textContent = `${visiblePhotos.length} shown`;
    $("photoGrid").innerHTML = visiblePhotos.map(p => `
      <article class="photo-card" data-photo="${p.id}">
        <img loading="lazy" src="${fileUrl(p.storage_path)}" alt="${escapeHtml(p.name)}">
        <div class="photo-caption"><strong>${escapeHtml(p.name)}</strong><span>${escapeHtml(folders.find(f=>f.id===p.folder_id)?.name || "Unsorted")}</span></div>
      </article>`).join("");
    $("photoGrid").querySelectorAll("[data-photo]").forEach(el=>el.addEventListener("click",()=>openPhoto(el.dataset.photo)));
    $("emptyState").classList.toggle("hidden", visiblePhotos.length>0 || visibleFolders.length>0);
    $("visibleCount").classList.toggle("hidden", visiblePhotos.length===0);
    $("folderGrid").classList.toggle("hidden", visibleFolders.length===0);
    $("uploadFolder").innerHTML = `<option value="">Unsorted</option>` + folders.map(f=>`<option value="${f.id}">${escapeHtml(f.name)}</option>`).join("");
  }

  async function deleteFolder(f) {
    const related=photos.filter(p=>p.folder_id===f.id);
    for(const p of related) await db.storage.from(bucket).remove([p.storage_path]);
    const {error}=await db.from("folders").delete().eq("id",f.id);
    if(error){toast(error.message);return;}
    folders=folders.filter(x=>x.id!==f.id); photos=photos.filter(p=>p.folder_id!==f.id);
    if(currentFolder===f.id)currentFolder=null; render(); toast("Folder deleted.");
  }

  function openPhoto(id) {
    activePhoto=photos.find(p=>p.id===id); if(!activePhoto)return;
    const url=fileUrl(activePhoto.storage_path);
    $("viewerName").textContent=activePhoto.name; $("viewerImage").src=url;
    $("viewerImage").alt=activePhoto.name; $("downloadLink").href=url;
    $("downloadLink").download=safeFileName(activePhoto.name);
    $("editPhotoBtn").classList.toggle("hidden",!isAdmin);
    $("deletePhotoBtn").classList.toggle("hidden",!isAdmin);
    $("viewerDialog").showModal();
  }

  $("themeBtn").onclick=()=>{
    const next=document.documentElement.dataset.theme==="dark"?"light":"dark";
    document.documentElement.dataset.theme=next; localStorage.setItem("gallery-theme",next);
    $("themeBtn").textContent=next==="dark"?"☾":"☼";
  };
  const savedTheme=localStorage.getItem("gallery-theme") || "light";
  document.documentElement.dataset.theme=savedTheme; $("themeBtn").textContent=savedTheme==="dark"?"☾":"☼";
  $("homeLink").onclick=e=>{e.preventDefault();currentFolder=null;render();};
  $("searchInput").addEventListener("input",render);
  $("loginOpen").onclick=()=>{ $("loginMessage").textContent=""; $("loginDialog").showModal(); };
  $("loginForm").onsubmit=async e=>{
    e.preventDefault(); if(!db){$("loginMessage").textContent="Configure Supabase first.";return;}
    const {error}=await db.auth.signInWithPassword({email:$("email").value,password:$("password").value});
    if(error){$("loginMessage").textContent=error.message;return;}
    $("loginDialog").close(); setAdmin(true); toast("Logged in."); await load();
  };
  $("logoutBtn").onclick=async()=>{await db.auth.signOut();setAdmin(false);toast("Logged out.");};
  $("newFolderBtn").onclick=()=>{editingFolder=null;$("folderName").value="";$("folderDialogTitle").textContent="Create folder";$("folderMessage").textContent="";$("folderDialog").showModal();};
  $("folderForm").onsubmit=async e=>{
    e.preventDefault(); const name=$("folderName").value.trim(); if(!name)return;
    const result=editingFolder
      ? await db.from("folders").update({name}).eq("id",editingFolder.id).select().single()
      : await db.from("folders").insert({name}).select().single();
    if(result.error){$("folderMessage").textContent=result.error.message;return;}
    if(editingFolder) folders=folders.map(f=>f.id===editingFolder.id?result.data:f); else folders.unshift(result.data);
    editingFolder=null;$("folderDialog").close();render();toast("Folder saved.");
  };
  $("uploadBtn").onclick=()=>{$("uploadMessage").textContent="";$("uploadProgress").textContent="";$("uploadDialog").showModal();};
  $("uploadForm").onsubmit=async e=>{
    e.preventDefault(); const files=[...$("fileInput").files]; if(!files.length)return;
    const folderId=$("uploadFolder").value || null;
    let done=0; $("uploadMessage").textContent="";
    for(const file of files){
      if(!["image/jpeg","image/png","image/webp","image/gif"].includes(file.type) || file.size>10*1024*1024){
        $("uploadMessage").textContent=`Skipped ${file.name}: use JPG, PNG, WebP or GIF under 10 MB.`;continue;
      }
      const path=`${crypto.randomUUID()}-${safeFileName(file.name)}`;
      const up=await db.storage.from(bucket).upload(path,file,{upsert:false,contentType:file.type});
      if(up.error){$("uploadMessage").textContent=up.error.message;continue;}
      const ins=await db.from("photos").insert({name:file.name.replace(/\.[^.]+$/,""),storage_path:path,folder_id:folderId}).select().single();
      if(ins.error){await db.storage.from(bucket).remove([path]);$("uploadMessage").textContent=ins.error.message;continue;}
      photos.unshift(ins.data); done++; $("uploadProgress").textContent=`Uploaded ${done} of ${files.length}`;
    }
    $("fileInput").value="";render();
    if(done){$("uploadMessage").textContent=`Successfully uploaded ${done} photo(s).`;toast("Upload complete.");}
  };
  $("viewerClose").onclick=()=>$("viewerDialog").close();
  $("editPhotoBtn").onclick=async()=>{
    if(!activePhoto)return;const name=prompt("New photo name:",activePhoto.name);if(!name?.trim())return;
    const {data,error}=await db.from("photos").update({name:name.trim()}).eq("id",activePhoto.id).select().single();
    if(error){toast(error.message);return;}photos=photos.map(p=>p.id===data.id?data:p);$("viewerName").textContent=data.name;render();toast("Photo renamed.");
  };
  $("deletePhotoBtn").onclick=async()=>{
    if(!activePhoto||!confirm(`Delete "${activePhoto.name}"?`))return;
    const {error:storageError}=await db.storage.from(bucket).remove([activePhoto.storage_path]);
    if(storageError){toast(storageError.message);return;}
    const {error}=await db.from("photos").delete().eq("id",activePhoto.id);
    if(error){toast(error.message);return;}
    photos=photos.filter(p=>p.id!==activePhoto.id);$("viewerDialog").close();render();toast("Photo deleted.");
  };
  if(db) db.auth.onAuthStateChange((_event,session)=>setAdmin(!!session));
  load();
})();