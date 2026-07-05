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
   
   /* =====================================================================
      MOBILE UX MODULE — Google Maps style bottom sheet (ADDITIVE ONLY)
      ---------------------------------------------------------------------
      Everything above this line is the original, unmodified application
      logic (map/marker rendering, routing, search, theming, data loading).
   
      This module does NOT alter any existing function, variable, or data
      flow. It only reacts to the DOM/state changes those functions already
      produce (e.g. the "open" class on #detailPanel, the isNavigating flag)
      and layers pure presentation behaviour on top, scoped to mobile widths:
   
        1. Remembers the warnet list's scroll position right before a card
           is tapped, so the "Back" button can restore it exactly.
        2. Wires the new "Back" button (mobile detail view) to simply hide
           the detail sheet and bring back the list — without touching the
           map, markers, or currentWarnet/activeMarkerId state.
        3. Toggles a body.is-navigating class that the mobile CSS uses to
           collapse the bottom sheet to fullscreen-map "navigation mode",
           and wires the floating "Stop Navigasi" button to the existing,
           untouched stopNavigation() function.
      ===================================================================== */
   (function initMobileSheetUX() {
     const isMobile = () => window.innerWidth <= 768;
   
     let savedListScrollTop = 0;
     let lastSheetState = "list"; // "list" | "detail" — what to restore after nav
   
     const warnetListEl = document.getElementById("warnetList");
     const detailPanelEl = document.getElementById("detailPanel");
     const panelBackBtn = document.getElementById("panelBack");
     const floatingStopBtn = document.getElementById("floatingStopBtn");
     const directionBtn = document.querySelector(".btn-direction");
   
     // 1) Capture list scroll position just before a card tap opens the
     //    detail sheet (capture phase runs before the existing click
     //    handlers registered on each .warnet-card).
     if (warnetListEl) {
       warnetListEl.addEventListener(
         "click",
         (e) => {
           if (e.target.closest(".warnet-card")) {
             savedListScrollTop = warnetListEl.scrollTop;
             lastSheetState = "detail";
           }
         },
         true
       );
     }
   
     // 2) Back button: close the detail sheet only, restore scroll — leave
     //    map position, active marker, and currentWarnet exactly as they are.
     if (panelBackBtn && detailPanelEl) {
       panelBackBtn.addEventListener("click", () => {
         detailPanelEl.classList.remove("open");
         lastSheetState = "list";
         requestAnimationFrame(() => {
           if (warnetListEl) warnetListEl.scrollTop = savedListScrollTop;
         });
       });
     }
   
     // 3) Keep body.is-navigating in sync with the existing isNavigating flag.
     function syncNavigationState() {
       if (!isMobile()) return;
   
       if (isNavigating) {
         document.body.classList.add("is-navigating");
         if (floatingStopBtn) floatingStopBtn.classList.add("show");
       } else {
         document.body.classList.remove("is-navigating");
         if (floatingStopBtn) floatingStopBtn.classList.remove("show");
   
         // Restore whichever sheet state was showing before navigation started
         if (detailPanelEl) {
           if (lastSheetState === "detail") {
             detailPanelEl.classList.add("open");
           } else {
             detailPanelEl.classList.remove("open");
           }
         }
       }
     }
   
     // The existing "Petunjuk Arah" button toggles isNavigating via
     // navigateToWarnet(); re-check state right after (its own listener,
     // attached earlier in this file, runs first).
     if (directionBtn) {
       directionBtn.addEventListener("click", () => {
         requestAnimationFrame(syncNavigationState);
       });
     }
   
     // Floating "Stop Navigasi" simply calls the existing stopNavigation().
     if (floatingStopBtn) {
       floatingStopBtn.addEventListener("click", () => {
         if (typeof stopNavigation === "function") stopNavigation();
         requestAnimationFrame(syncNavigationState);
       });
     }
   
     window.addEventListener("resize", syncNavigationState);
   })();