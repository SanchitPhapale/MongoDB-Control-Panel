const $ = (id) => document.getElementById(id);
let databases = [];
let selectedDb = null;
let selectedCollection = null;
let pageSkip = 0;
const pageSize = 25;

function fmtBytes(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
  const n = Number(value);
  if (n < 1024) return `${n.toFixed(0)} B`;
  const units = ["KB", "MB", "GB", "TB", "PB"];
  let x = n / 1024, i = 0;
  while (x >= 1024 && i < units.length - 1) { x /= 1024; i++; }
  return `${x.toFixed(x >= 100 ? 0 : x >= 10 ? 1 : 2)} ${units[i]}`;
}
function fmtNumber(value) {
  return value === null || value === undefined ? "—" : Number(value).toLocaleString();
}
function showError(message) {
  $("errorBox").textContent = message;
  $("errorBox").classList.remove("hidden");
}
function clearError() {
  $("errorBox").textContent = "";
  $("errorBox").classList.add("hidden");
}
async function api(url) {
  const response = await fetch(url);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Request failed");
  return body;
}
function setConnection(connected, text) {
  const el = $("connectionStatus");
  el.className = "connection-status " + (connected ? "ok" : "bad");
  el.innerHTML = `<i></i> ${text}`;
  $("sidebarStatus").textContent = connected ? "Connected" : "Connection issue";
  document.querySelector(".status-dot").classList.toggle("online", connected);
}
async function connectAndLoad() {
  clearError();
  $("connectBtn").disabled = true;
  $("connectBtn").textContent = "Connecting…";
  try {
    await api("/api/status");
    setConnection(true, "Connected");
    await loadDatabases();
  } catch (e) {
    setConnection(false, "Connection failed");
    showError(e.message);
  } finally {
    $("connectBtn").disabled = false;
    $("connectBtn").textContent = "Test connection";
  }
}
async function loadDatabases() {
  const data = await api("/api/databases");
  databases = data.databases || [];
  $("dbCount").textContent = fmtNumber(databases.length);
  $("dbTableCount").textContent = `${databases.length} DATABASE${databases.length === 1 ? "" : "S"}`;

  const totals = databases.reduce((a, d) => {
    a.data += d.dataSize || 0;
    a.storage += d.storageSize || 0;
    a.docs += d.objects || 0;
    return a;
  }, { data: 0, storage: 0, docs: 0 });

  $("totalData").textContent = fmtBytes(totals.data);
  $("totalStorage").textContent = fmtBytes(totals.storage);
  $("totalDocs").textContent = fmtNumber(totals.docs);

  renderDatabaseNav();
  renderDatabaseTable();
  renderStorage(totals.storage);
  renderBarChart();

  if (selectedDb && databases.some(d => d.name === selectedDb)) {
    await loadCollections(selectedDb);
  } else {
    $("collectionsPanel").classList.add("hidden");
    $("documentsPanel").classList.add("hidden");
  }
}
function renderDatabaseNav() {
  const nav = $("databaseNav");
  nav.innerHTML = "";
  if (!databases.length) {
    nav.innerHTML = '<p class="muted">No databases available</p>';
    return;
  }
  databases.forEach(db => {
    const button = document.createElement("button");
    button.className = "db-nav-item" + (selectedDb === db.name ? " selected" : "");
    button.textContent = db.name;
    button.title = db.name;
    button.onclick = () => selectDatabase(db.name);
    nav.appendChild(button);
  });
}
function renderDatabaseTable() {
  const tbody = $("dbTable");
  tbody.innerHTML = "";
  if (!databases.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty-cell">No databases visible to this database user.</td></tr>';
    return;
  }
  databases.forEach(db => {
    const tr = document.createElement("tr");
    tr.innerHTML = `<td></td><td>${fmtNumber(db.collections)}</td><td>${fmtNumber(db.objects)}</td><td>${fmtBytes(db.dataSize)}</td><td>${fmtBytes(db.storageSize)}</td><td><button class="table-action">Inspect</button></td>`;
    tr.children[0].textContent = db.name;
    tr.querySelector("button").onclick = () => selectDatabase(db.name);
    tbody.appendChild(tr);
  });
}
function renderStorage(storageBytes) {
  const limitMb = Math.max(1, Number($("limitInput").value) || 512);
  const limitBytes = limitMb * 1024 * 1024;
  const usedRatio = Math.max(0, Math.min(1, storageBytes / limitBytes));
  const remaining = Math.max(0, limitBytes - storageBytes);
  $("donut").style.background = `conic-gradient(var(--blue) ${usedRatio * 360}deg, #e9edf5 0deg)`;
  $("usedPct").textContent = `${Math.round(usedRatio * 100)}%`;
  $("usedLegend").textContent = fmtBytes(storageBytes);
  $("remainingLegend").textContent = fmtBytes(remaining);
}
function renderBarChart() {
  const chart = $("barChart");
  chart.innerHTML = "";
  if (!databases.length) {
    chart.innerHTML = '<div class="empty-state">No database statistics available.</div>';
    return;
  }
  const max = Math.max(...databases.map(d => d.storageSize || 0), 1);
  databases.slice().sort((a,b) => (b.storageSize || 0) - (a.storageSize || 0)).forEach(db => {
    const row = document.createElement("div");
    row.className = "bar-row";
    const name = document.createElement("div");
    name.className = "bar-name";
    name.textContent = db.name;
    name.title = db.name;
    const track = document.createElement("div");
    track.className = "bar-track";
    const fill = document.createElement("div");
    fill.className = "bar-fill";
    fill.style.width = `${Math.max(1, (db.storageSize || 0) / max * 100)}%`;
    track.appendChild(fill);
    const value = document.createElement("div");
    value.className = "bar-value";
    value.textContent = fmtBytes(db.storageSize || 0);
    row.append(name, track, value);
    chart.appendChild(row);
  });
}
async function selectDatabase(name) {
  selectedDb = name;
  selectedCollection = null;
  pageSkip = 0;
  clearError();
  renderDatabaseNav();
  await loadCollections(name);
}
async function loadCollections(name) {
  try {
    const data = await api(`/api/db/${encodeURIComponent(name)}/collections`);
    $("collectionsPanel").classList.remove("hidden");
    $("documentsPanel").classList.add("hidden");
    $("collectionsTitle").textContent = `Collections • ${name}`;
    const cards = $("collectionCards");
    cards.innerHTML = "";
    if (!data.collections.length) {
      cards.innerHTML = '<div class="empty-state">No collections available, or your user does not have permission to list them.</div>';
      return;
    }
    data.collections.forEach(col => {
      const button = document.createElement("button");
      button.className = "collection-card";
      const strong = document.createElement("strong");
      strong.textContent = col.name;
      const span = document.createElement("span");
      span.textContent = `${fmtNumber(col.documents)} documents · ${fmtBytes(col.storageSize)}`;
      button.append(strong, span);
      button.onclick = () => loadDocuments(name, col.name, 0);
      cards.appendChild(button);
    });
  } catch (e) {
    showError(e.message);
  }
}
async function loadDocuments(db, collection, skip) {
  selectedDb = db;
  selectedCollection = collection;
  pageSkip = skip;
  clearError();
  try {
    const data = await api(`/api/db/${encodeURIComponent(db)}/collection/${encodeURIComponent(collection)}/documents?limit=${pageSize}&skip=${pageSkip}`);
    $("documentsPanel").classList.remove("hidden");
    $("documentsTitle").textContent = `${db} / ${collection}`;
    $("documentsView").textContent = JSON.stringify(data.documents, null, 2);
    $("prevPage").disabled = pageSkip === 0;
    $("nextPage").disabled = data.documents.length < pageSize;
  } catch (e) {
    showError(e.message);
  }
}
$("connectBtn").addEventListener("click", connectAndLoad);
$("refreshBtn").addEventListener("click", connectAndLoad);
$("applyLimit").addEventListener("click", () => {
  const storage = databases.reduce((sum, db) => sum + (db.storageSize || 0), 0);
  renderStorage(storage);
});
$("prevPage").addEventListener("click", () => {
  if (selectedDb && selectedCollection && pageSkip > 0) {
    loadDocuments(selectedDb, selectedCollection, Math.max(0, pageSkip - pageSize));
  }
});
$("nextPage").addEventListener("click", () => {
  if (selectedDb && selectedCollection) loadDocuments(selectedDb, selectedCollection, pageSkip + pageSize);
});
connectAndLoad();
