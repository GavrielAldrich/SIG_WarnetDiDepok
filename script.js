/* =============================================
   SIG WARNET KOTA DEPOK — script.js
   Interactive GIS Map with Leaflet.js
   ============================================= */

"use strict";

/* ===================================================
   DATA WARNET (Dummy Data — sesuaikan dengan real data)
   =================================================== */
let WARNET_DATA = [];

fetch("warnet_depok.json")
  .then((res) => res.json())
  .then((data) => {
    WARNET_DATA = data; // ganti dari .push(data) jadi assignment langsung
  })
  .catch((err) => console.error("Gagal load data warnet:", err));
/* =============================================
   MAP INITIALIZATION
   ============================================= */
let map;
let markers = {};
let activeMarkerId = null;
let depokLayer;
let isSidebarOpen = false;
let currentWarnet = null; // <-- tambahan baru
let routingControl = null;
let isNavigating = false;

// Pusat Kota Depok
const DEPOK_CENTER = [-6.39, 106.82];
const DEPOK_ZOOM = 12;

function initMap() {
  map = L.map("map", {
    center: DEPOK_CENTER,
    zoom: DEPOK_ZOOM,
    zoomControl: false,
    scrollWheelZoom: true,
    smoothWheelZoom: true,
    smoothSensitivity: 1.2,
  });

  // Tile Layer — CartoDB Positron (clean, modern look)
  const lightTile = L.tileLayer(
    "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
    {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org">OSM</a> &copy; <a href="https://carto.com">CARTO</a>',
      subdomains: "abcd",
      maxZoom: 19,
    }
  );

  lightTile.addTo(map);

  // Tambahkan polygon batas Kota Depok
  addDepokBoundary();

  // Tambahkan semua marker warnet
  addWarnetMarkers();

  // Sembunyikan loading overlay
  setTimeout(() => {
    document.getElementById("loadingOverlay").classList.add("hidden");
  }, 900);
}

let userMarker = null;

function locateUser() {
  if (!navigator.geolocation) {
    alert("Browser tidak mendukung Geolocation.");
    return;
  }

  navigator.geolocation.watchPosition(
    function (position) {
      const lat = position.coords.latitude;
      const lng = position.coords.longitude;

      if (userMarker) {
        userMarker.setLatLng([lat, lng]);
      } else {
        userMarker = L.marker([lat, lng])
          .addTo(map)
          .bindPopup("📍 Lokasi Anda");
      }
    },

    function (error) {
      console.log(error);
    },

    {
      enableHighAccuracy: true,
      maximumAge: 0,
      timeout: 10000,
    }
  );
}

/* =============================================
   NAVIGASI / PETUNJUK ARAH
   ============================================= */
function navigateToWarnet(warnet) {
  // Kalau lagi navigasi, tombol berfungsi sebagai "Stop"
  if (isNavigating) {
    stopNavigation();
    return;
  }

  if (!warnet || warnet.lat == null || warnet.lng == null) {
    alert("Koordinat warnet tidak tersedia.");
    return;
  }

  if (!userMarker) {
    alert(
      "Lokasi Anda belum terdeteksi. Izinkan akses lokasi terlebih dahulu."
    );
    return;
  }

  const userPos = userMarker.getLatLng();

  if (routingControl) {
    map.removeControl(routingControl);
  }

  routingControl = L.Routing.control({
    waypoints: [
      L.latLng(userPos.lat, userPos.lng),
      L.latLng(warnet.lat, warnet.lng),
    ],
    routeWhileDragging: false,
    addWaypoints: false,
    draggableWaypoints: false,
    fitSelectedRoutes: true,
    show: true,
    createMarker: function () {
      return null;
    },
    lineOptions: {
      styles: [{ color: "#3b6cf4", weight: 5, opacity: 0.8 }],
    },
  }).addTo(map);

  isNavigating = true;
  hideOtherMarkers(warnet.id);
  updateDirectionButton(true);
}

function stopNavigation() {
  if (routingControl) {
    map.removeControl(routingControl);
    routingControl = null;
  }
  isNavigating = false;
  showAllMarkers();
  updateDirectionButton(false);
}

function hideOtherMarkers(exceptId) {
  Object.entries(markers).forEach(([id, marker]) => {
    if (Number(id) !== exceptId) {
      map.removeLayer(marker);
    }
  });
}

function showAllMarkers() {
  Object.values(markers).forEach((marker) => {
    if (!map.hasLayer(marker)) {
      marker.addTo(map);
    }
  });
}

function updateDirectionButton(navigating) {
  const btn = document.querySelector(".btn-direction");
  if (navigating) {
    btn.innerHTML = `<i class="ri-close-line"></i> Stop Navigasi`;
    btn.classList.add("btn-direction-stop");
  } else {
    btn.innerHTML = `<i class="ri-navigation-line"></i> Petunjuk Arah`;
    btn.classList.remove("btn-direction-stop");
  }
}

document.querySelector(".btn-direction").addEventListener("click", () => {
  navigateToWarnet(currentWarnet);
});

/* =============================================
   DEPOK BOUNDARY POLYGON
   ============================================= */
function addDepokBoundary() {
  fetch("data/Depok.geojson")
    .then((response) => response.json())
    .then((data) => {
      depokLayer = L.geoJSON(data, {
        style: {
          color: "#3b6cf4",
          weight: 2.5,
          opacity: 0.9,
          fillColor: "#3b6cf4",
          fillOpacity: 0.06,
        },
      }).addTo(map);

      map.fitBounds(depokLayer.getBounds());
    });
}

/* =============================================
   WARNET MARKERS
   ============================================= */
function createMarkerIcon(warnet, isActive = false) {
  const pinClass =
    warnet.status === "open" ? "marker-pin" : "marker-pin marker-pin-closed";
  const html = `
    <div class="custom-marker ${isActive ? "marker-active" : ""}">
      <div class="${pinClass}"></div>
      <div class="marker-shadow"></div>
    </div>`;

  return L.divIcon({
    html,
    className: "",
    iconSize: [40, 48],
    iconAnchor: [20, 46],
    popupAnchor: [0, -46],
  });
}

function addWarnetMarkers() {
  WARNET_DATA.forEach((warnet) => {
    const marker = L.marker([warnet.lat, warnet.lng], {
      icon: createMarkerIcon(warnet, false),
      riseOnHover: true,
    }).addTo(map);

    // Tooltip on hover
    marker.bindTooltip(warnet.nama, {
      direction: "top",
      offset: [0, -46],
      className: "",
    });

    // Click handler
    marker.on("click", () => selectWarnet(warnet.id));

    markers[warnet.id] = marker;
  });
}

/* =============================================
   SELECT WARNET (main interaction)
   ============================================= */
function selectWarnet(id) {
  const warnet = WARNET_DATA.find((w) => w.id === id);
  if (!warnet) return;

  if (isNavigating) {
    stopNavigation();
  }

  // Deactivate previous
  if (activeMarkerId && activeMarkerId !== id) {
    const prev = WARNET_DATA.find((w) => w.id === activeMarkerId);
    if (prev) {
      markers[activeMarkerId].setIcon(createMarkerIcon(prev, false));
    }
    document
      .querySelectorAll(".warnet-card")
      .forEach((c) => c.classList.remove("active"));
  }

  activeMarkerId = id;

  // Activate new marker with animation
  markers[id].setIcon(createMarkerIcon(warnet, true));

  // Smooth zoom to marker
  map.flyTo([warnet.lat, warnet.lng], 15, {
    animate: true,
    duration: 0.9,
    easeLinearity: 0.35,
  });

  // Update detail panel
  openDetailPanel(warnet);

  // Highlight sidebar card
  document
    .querySelectorAll(".warnet-card")
    .forEach((c) => c.classList.remove("active"));
  const card = document.querySelector(`[data-id="${id}"]`);
  if (card) {
    card.classList.add("active");
    card.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  // Close mobile sidebar
  if (window.innerWidth <= 768) {
    closeMobileSidebar();
  }
}

/* =============================================
   DETAIL PANEL
   ============================================= */
function openDetailPanel(warnet) {
  const panel = document.getElementById("detailPanel");
  currentWarnet = warnet; // <-- tambahan baru, taruh di baris pertama

  // Fill data
  document.getElementById("panelName").textContent = warnet.nama;
  document.getElementById(
    "panelKecamatan"
  ).textContent = `Kec. ${warnet.kecamatan}`;
  document.getElementById("panelAlamat").textContent = warnet.alamat;
  document.getElementById("panelKoordinat").textContent = `${warnet.lat.toFixed(
    5
  )}, ${warnet.lng.toFixed(5)}`;
  document.getElementById(
    "panelWilayah"
  ).textContent = `${warnet.kecamatan} / ${warnet.kelurahan}`;
  document.getElementById("panelJam").textContent = warnet.jam;
  document.getElementById("panelTelp").textContent = warnet.telp;

  const statusEl = document.getElementById("panelStatus");
  if (warnet.status === "open") {
    statusEl.textContent = "● Buka";
    statusEl.className = "panel-status open";
  } else {
    statusEl.textContent = "● Tutup";
    statusEl.className = "panel-status closed";
  }

  // Photo
  const photo = document.getElementById("panelPhoto");
  photo.src = warnet.foto;
  photo.alt = `Foto ${warnet.nama}`;

  // Tags
  const tagsEl = document.getElementById("panelTags");
  tagsEl.innerHTML = warnet.tags
    .map((t) => `<span class="tag">${t}</span>`)
    .join("");

  // Open panel
  panel.classList.add("open");
}

function closeDetailPanel() {
  const panel = document.getElementById("detailPanel");
  panel.classList.remove("open");

  if (isNavigating) {
    stopNavigation();
  }

  // Deactivate marker
  if (activeMarkerId) {
    const prev = WARNET_DATA.find((w) => w.id === activeMarkerId);
    if (prev) markers[activeMarkerId].setIcon(createMarkerIcon(prev, false));
    activeMarkerId = null;
  }

  // Reset sidebar
  document
    .querySelectorAll(".warnet-card")
    .forEach((c) => c.classList.remove("active"));

  // Reset map view
  map.flyTo(DEPOK_CENTER, DEPOK_ZOOM, { animate: true, duration: 0.7 });
}

/* =============================================
   SIDEBAR — WARNET LIST
   ============================================= */
function renderWarnetList(data = WARNET_DATA) {
  const container = document.getElementById("warnetList");
  container.innerHTML = "";

  if (data.length === 0) {
    container.innerHTML = `
      <div style="padding:24px;text-align:center;color:var(--text-muted);">
        <i class="ri-search-line" style="font-size:32px;display:block;margin-bottom:8px;opacity:0.4;"></i>
        Warnet tidak ditemukan
      </div>`;
    return;
  }

  data.forEach((warnet, index) => {
    const card = document.createElement("div");
    card.className = `warnet-card${
      activeMarkerId === warnet.id ? " active" : ""
    }`;
    card.dataset.id = warnet.id;
    card.style.animationDelay = `${index * 0.04}s`;

    card.innerHTML = `
      <div class="warnet-card-icon">🖥️</div>
      <div class="warnet-card-body">
        <div class="warnet-card-name">${warnet.nama}</div>
        <div class="warnet-card-loc">
          <i class="ri-map-pin-2-line" style="font-size:10px;"></i>
          Kec. ${warnet.kecamatan}
        </div>
      </div>
      <div class="warnet-card-status ${
        warnet.status === "open" ? "status-open" : "status-closed"
      }"></div>`;

    card.addEventListener("click", () => selectWarnet(warnet.id));
    container.appendChild(card);
  });

  // Update stat chip
  document.getElementById("total-warnet").textContent = `${data.length} Warnet`;
}

/* =============================================
   SEARCH
   ============================================= */
document.getElementById("searchInput").addEventListener("input", function () {
  const q = this.value.toLowerCase().trim();
  const filtered = WARNET_DATA.filter(
    (w) =>
      w.nama.toLowerCase().includes(q) ||
      w.kecamatan.toLowerCase().includes(q) ||
      w.kelurahan.toLowerCase().includes(q) ||
      w.alamat.toLowerCase().includes(q)
  );
  renderWarnetList(filtered);
});

/* =============================================
   THEME TOGGLE
   ============================================= */
function initTheme() {
  const savedTheme = localStorage.getItem("sig-theme") || "light";
  applyTheme(savedTheme);
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const icon = document.getElementById("themeIcon");
  icon.className = theme === "dark" ? "ri-moon-line" : "ri-sun-line";
  localStorage.setItem("sig-theme", theme);
}

document.getElementById("themeToggle").addEventListener("click", () => {
  const current = document.documentElement.dataset.theme;
  applyTheme(current === "dark" ? "light" : "dark");
});

/* =============================================
   CUSTOM MAP CONTROLS
   ============================================= */
document.getElementById("btnZoomIn").addEventListener("click", () => {
  map.zoomIn(1);
});

document.getElementById("btnZoomOut").addEventListener("click", () => {
  map.zoomOut(1);
});

document.getElementById("btnReset").addEventListener("click", () => {
  closeDetailPanel();
});

/* =============================================
   PANEL CLOSE
   ============================================= */
document.getElementById("panelClose").addEventListener("click", () => {
  closeDetailPanel();
});

/* =============================================
   MOBILE SIDEBAR
   ============================================= */
function openMobileSidebar() {
  document.getElementById("sidebar").classList.add("mobile-open");
  isSidebarOpen = true;
}

function closeMobileSidebar() {
  document.getElementById("sidebar").classList.remove("mobile-open");
  isSidebarOpen = false;
}

document.getElementById("mobileSidebarToggle").addEventListener("click", () => {
  if (isSidebarOpen) {
    closeMobileSidebar();
  } else {
    openMobileSidebar();
  }
});

// Close mobile sidebar when clicking on map
document.getElementById("map").addEventListener("click", () => {
  if (window.innerWidth <= 768) {
    closeMobileSidebar();
  }
});

/* =============================================
   MAP CLICK — deselect when clicking empty area
   ============================================= */
// Will be added after map is initialized

/* =============================================
   KEYBOARD SHORTCUTS
   ============================================= */
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeDetailPanel();
    closeMobileSidebar();
  }
});

("use strict");

// ... (semua fungsi initMap, addDepokBoundary, addWarnetMarkers, dll tetap sama) ...

/* =============================================
   INIT
   ============================================= */
function loadDataAndInit() {
  fetch("warnet_depok.json")
    .then((res) => res.json())
    .then((data) => {
      WARNET_DATA = data;
      console.log("Data warnet:", WARNET_DATA);

      initTheme();
      initMap();
      renderWarnetList();
      locateUser();

      setTimeout(() => {
        map.on("click", (e) => {
          if (activeMarkerId) {
            const latlng = e.latlng;
            let clickedMarker = false;
            Object.values(markers).forEach((m) => {
              const mPos = m.getLatLng();
              if (
                Math.abs(mPos.lat - latlng.lat) < 0.003 &&
                Math.abs(mPos.lng - latlng.lng) < 0.003
              ) {
                clickedMarker = true;
              }
            });
            if (!clickedMarker) closeDetailPanel();
          }
        });
      }, 1000);
    })
    .catch((err) => console.error("Gagal load data warnet:", err));
}

document.addEventListener("DOMContentLoaded", loadDataAndInit);
