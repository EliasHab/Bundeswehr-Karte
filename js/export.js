/*
 * Mehrseitiger PDF-Bericht.
 *
 * Erzeugt eine eigene Offscreen-Karte, damit die sichtbare Leaflet-Karte
 * waehrend des Exports unveraendert bleibt. Der Bericht enthaelt eine
 * Titelseite, je militaerischem Anlagentyp eine Deutschland-Uebersicht und
 * Detailkarten fuer alle Kreise mit passenden Objekten.
 */

(function () {
  "use strict";

  const EXPORT_SIZE = { width: 1123, height: 794 };
  const GERMANY_BOUNDS = [[47.2, 5.8], [55.1, 15.1]];
  const FOOTER_TEXT =
    "Kein Anspruch auf Vollständigkeit. Informationsdokument auf Basis öffentlich verfügbarer Daten. " +
    "Quellen: © OpenStreetMap-Mitwirkende (ODbL), © GeoBasis-DE / BKG (2023).";

  let kreiseCache = null;
  let activeJob = null;

  document.addEventListener("DOMContentLoaded", function () {
    const btn = document.getElementById("export-pdf");
    if (btn) btn.addEventListener("click", startPdfExport);
  });

  async function startPdfExport() {
    if (activeJob) return;

    const depsError = dependencyError();
    if (depsError) {
      alert(depsError);
      return;
    }

    const features = getMilitaryFeatures();
    if (features.length === 0) {
      alert("Es sind noch keine militaerischen Anlagen geladen.");
      return;
    }

    activeJob = { cancelled: false, page: 0 };
    const overlay = createProgressOverlay(activeJob);
    const exportMap = createExportMap();

    try {
      setExportButtonBusy(true);
      updateProgress(overlay, "Kreisdaten werden geladen ...", 3);
      const kreise = await loadKreise();
      indexKreise(kreise);
      await assignKreise(features, kreise, overlay, activeJob);
      throwIfCancelled(activeJob);

      const chapters = buildChapters(features);
      if (chapters.length === 0) {
        alert("Keine Anlagentypen mit Objekten gefunden.");
        return;
      }

      const DocCtor = window.jspdf.jsPDF;
      const doc = new DocCtor({ orientation: "landscape", unit: "pt", format: "a4" });
      const layout = pageLayout(doc);

      addTitlePage(doc, layout, chapters, features.length);
      activeJob.page = doc.getNumberOfPages();

      for (let c = 0; c < chapters.length; c++) {
        const chapter = chapters[c];
        throwIfCancelled(activeJob);

        updateProgress(
          overlay,
          "Kapitel " + (c + 1) + "/" + chapters.length + " - " + chapter.label + " - Übersicht",
          progressFor(c, chapters.length, 0, chapter.groups.length + 1)
        );
        await renderOverviewPage(doc, layout, exportMap, chapter, c + 1, chapters.length, activeJob);
        activeJob.page += 1;

        for (let g = 0; g < chapter.groups.length; g++) {
          const group = chapter.groups[g];
          throwIfCancelled(activeJob);
          updateProgress(
            overlay,
            "Kapitel " + (c + 1) + "/" + chapters.length +
              " - Kreis " + (g + 1) + "/" + chapter.groups.length +
              " - " + group.label,
            progressFor(c, chapters.length, g + 1, chapter.groups.length + 1)
          );
          await renderDetailPage(doc, layout, exportMap, chapter, group, activeJob);
          activeJob.page += 1;
        }
      }

      throwIfCancelled(activeJob);
      updateProgress(overlay, "PDF wird gespeichert ...", 100);
      doc.save("Risiko-Bericht-Deutschland.pdf");
      updateProgress(overlay, "PDF-Bericht wurde erstellt.", 100);
      await sleep(450);
    } catch (e) {
      if (e && e.name === "ExportCancelled") {
        updateProgress(overlay, "Export abgebrochen.", 100);
        await sleep(350);
      } else {
        console.error("PDF-Erzeugung fehlgeschlagen:", e);
        alert("PDF-Erzeugung fehlgeschlagen: " + (e && e.message ? e.message : e));
      }
    } finally {
      destroyExportMap(exportMap);
      overlay.remove();
      setExportButtonBusy(false);
      activeJob = null;
    }
  }

  function dependencyError() {
    if (!window.jspdf || !window.jspdf.jsPDF) return "jsPDF wurde nicht geladen.";
    if (!window.html2canvas) return "html2canvas wurde nicht geladen.";
    if (typeof L === "undefined") return "Leaflet wurde nicht geladen.";
    if (typeof turf === "undefined") return "Turf wurde nicht geladen.";
    return "";
  }

  function getMilitaryFeatures() {
    const source = (typeof allFeatures !== "undefined" && Array.isArray(allFeatures)) ? allFeatures : [];
    return source.filter(function (f) {
      return f && f.category === "military" && Array.isArray(f.center) && f.center.length === 2;
    });
  }

  async function loadKreise() {
    if (kreiseCache) return kreiseCache;
    const res = await fetch("data/kreise.geojson");
    if (!res.ok) throw new Error("data/kreise.geojson konnte nicht geladen werden.");
    const data = await res.json();
    kreiseCache = Array.isArray(data.features) ? data.features : [];
    return kreiseCache;
  }

  function indexKreise(kreise) {
    kreise.forEach(function (kreis) {
      if (!kreis._bbox) kreis._bbox = geometryBBox(kreis.geometry);
    });
  }

  async function assignKreise(features, kreise, overlay, job) {
    for (let i = 0; i < features.length; i++) {
      throwIfCancelled(job);
      const f = features[i];
      if (!f._kreis) f._kreis = findKreisForFeature(f, kreise);
      if (i % 50 === 0) {
        updateProgress(
          overlay,
          "Kreis-Zuordnung " + Math.min(i + 1, features.length) + "/" + features.length,
          3 + Math.round((i / Math.max(1, features.length)) * 7)
        );
        await yieldExportUI();
      }
    }
  }

  function findKreisForFeature(f, kreise) {
    const lat = Number(f.center[0]);
    const lon = Number(f.center[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return fallbackKreis(f);
    const pt = turf.point([lon, lat]);

    for (const kreis of kreise) {
      if (!kreis._bbox || !pointInBBox(lon, lat, kreis._bbox)) continue;
      try {
        if (turf.booleanPointInPolygon(pt, kreis)) {
          const p = kreis.properties || {};
          return {
            name: p.name || "Ohne Zuordnung",
            full: p.full || p.name || "Ohne Zuordnung",
            bundesland: p.bundesland || f.bundesland || "Ohne Bundesland",
            code: p.code || ""
          };
        }
      } catch (e) {
        console.warn("Kreis-Zuordnung fehlgeschlagen:", e);
      }
    }

    return fallbackKreis(f);
  }

  function fallbackKreis(f) {
    return {
      name: "Ohne Zuordnung",
      full: "Ohne Zuordnung",
      bundesland: f.bundesland || "Ohne Bundesland",
      code: "unassigned"
    };
  }

  function buildChapters(features) {
    const filters = (CONFIG.militarySubtypeFilters || []).filter(function (filter) {
      return filter && filter.id !== "all" && Array.isArray(filter.subtypes);
    });

    return filters.map(function (filter) {
      const chapterFeatures = features.filter(function (f) {
        return filter.subtypes.indexOf(f.subtype || "military_area") !== -1;
      });
      return {
        id: filter.id,
        label: filter.label,
        features: chapterFeatures,
        groups: groupByKreis(chapterFeatures)
      };
    }).filter(function (chapter) {
      return chapter.features.length > 0;
    });
  }

  function groupByKreis(features) {
    const byKey = {};
    features.forEach(function (f) {
      const k = f._kreis || fallbackKreis(f);
      const key = (k.bundesland || "") + "|" + (k.code || k.full || k.name);
      if (!byKey[key]) {
        byKey[key] = {
          key: key,
          label: k.full || k.name || "Ohne Zuordnung",
          bundesland: k.bundesland || "Ohne Bundesland",
          code: k.code || "",
          features: []
        };
      }
      byKey[key].features.push(f);
    });

    return Object.keys(byKey).map(function (key) {
      return byKey[key];
    }).sort(function (a, b) {
      return (a.bundesland + " " + a.label).localeCompare(b.bundesland + " " + b.label, "de");
    });
  }

  function createExportMap() {
    const wrap = document.createElement("div");
    wrap.className = "pdf-export-map-wrap";
    wrap.style.width = EXPORT_SIZE.width + "px";
    wrap.style.height = EXPORT_SIZE.height + "px";

    const mapEl = document.createElement("div");
    mapEl.className = "pdf-export-map";
    wrap.appendChild(mapEl);
    document.body.appendChild(wrap);

    const exportMap = L.map(mapEl, {
      preferCanvas: true,
      zoomControl: false,
      attributionControl: false,
      fadeAnimation: false,
      markerZoomAnimation: false,
      zoomAnimation: false
    });

    const tileConfig = getActiveExportTileConfig();
    const tileLayer = L.tileLayer(tileConfig.url, {
      maxZoom: tileConfig.maxZoom || CONFIG.tiles.maxZoom,
      crossOrigin: true
    }).addTo(exportMap);

    exportMap.setView(CONFIG.map.center, CONFIG.map.zoom);
    return { wrap: wrap, mapEl: mapEl, map: exportMap, tileLayer: tileLayer, layer: null };
  }

  function getActiveExportTileConfig() {
    try {
      if (typeof activeBaseLayerKey !== "undefined" &&
          CONFIG.baseLayers &&
          CONFIG.baseLayers[activeBaseLayerKey]) {
        return CONFIG.baseLayers[activeBaseLayerKey];
      }
    } catch (e) {
      // Fallback unten verwenden.
    }
    return CONFIG.tiles;
  }

  function destroyExportMap(exportMap) {
    if (!exportMap) return;
    try { exportMap.map.remove(); } catch (e) { /* ignore */ }
    if (exportMap.wrap) exportMap.wrap.remove();
  }

  async function renderOverviewPage(doc, layout, exportMap, chapter, chapterNo, chapterCount, job) {
    resetExportLayer(exportMap);
    const style = CONFIG.categories.military || CONFIG.fallbackCategory;
    chapter.features.forEach(function (f) {
      L.circle([f.center[0], f.center[1]], {
        radius: f.riskRadiusMeters || CONFIG.defaultRiskRadiusMeters,
        color: style.zoneColor,
        weight: 1.1,
        fillColor: style.zoneFill,
        fillOpacity: 0.24
      }).addTo(exportMap.layer);
    });

    exportMap.map.fitBounds(GERMANY_BOUNDS, { padding: [14, 14], animate: false });
    await captureMapPage(doc, layout, exportMap, {
      title: chapter.label,
      subtitle: "Übersicht Deutschland",
      meta: chapter.features.length + " Objekt(e) - Kapitel " + chapterNo + "/" + chapterCount
    }, job);
  }

  async function renderDetailPage(doc, layout, exportMap, chapter, group, job) {
    resetExportLayer(exportMap);
    group.features.forEach(function (f) {
      addDetailFeature(exportMap.layer, f);
    });

    fitDetailBounds(exportMap.map, group.features);
    await captureMapPage(doc, layout, exportMap, {
      title: chapter.label,
      subtitle: group.label + ", " + group.bundesland,
      meta: group.features.length + " Objekt(e)"
    }, job);
  }

  function resetExportLayer(exportMap) {
    if (exportMap.layer) exportMap.map.removeLayer(exportMap.layer);
    exportMap.layer = L.layerGroup().addTo(exportMap.map);
  }

  function addDetailFeature(layer, f) {
    const style = CONFIG.categories[f.category] || CONFIG.fallbackCategory;
    const radius = (f.riskRadiusMeters || CONFIG.defaultRiskRadiusMeters) / 1000;

    if (f.geometry && radius > 0) {
      if (f.geometry.type === "Point") {
        L.circle([f.center[0], f.center[1]], {
          radius: f.riskRadiusMeters || CONFIG.defaultRiskRadiusMeters,
          color: style.zoneColor,
          weight: 1.2,
          fillColor: style.zoneFill,
          fillOpacity: style.zoneFillOpacity ?? 0.25
        }).addTo(layer);
      } else {
        const buffered = bufferGeometry(f.geometry, radius);
        if (buffered) {
          L.geoJSON(buffered, {
            style: {
              color: style.zoneColor,
              weight: 1,
              fillColor: style.zoneFill,
              fillOpacity: style.zoneFillOpacity ?? 0.25
            }
          }).addTo(layer);
        }
      }
    }

    if (f.geometry && f.geometry.type !== "Point") {
      L.geoJSON(f.geometry, {
        style: {
          color: style.outlineColor,
          weight: 1.4,
          fill: false,
          dashArray: "4 3"
        }
      }).addTo(layer);
    } else {
      L.circleMarker([f.center[0], f.center[1]], {
        radius: 5,
        color: style.outlineColor,
        weight: 1.5,
        fillColor: style.zoneFill,
        fillOpacity: 0.8
      }).addTo(layer);
    }
  }

  function fitDetailBounds(exportLeafletMap, features) {
    if (features.length === 1) {
      exportLeafletMap.setView([features[0].center[0], features[0].center[1]], 14, { animate: false });
      return;
    }

    const bounds = L.latLngBounds(features.map(function (f) {
      return [f.center[0], f.center[1]];
    }));
    if (!bounds.isValid()) {
      exportLeafletMap.setView(CONFIG.map.center, 11, { animate: false });
      return;
    }

    exportLeafletMap.fitBounds(bounds.pad(0.45), { padding: [80, 80], animate: false, maxZoom: 15 });
    const zoom = exportLeafletMap.getZoom();
    if (zoom < 11) exportLeafletMap.setZoom(11, { animate: false });
    if (zoom > 15) exportLeafletMap.setZoom(15, { animate: false });
  }

  async function captureMapPage(doc, layout, exportMap, header, job) {
    throwIfCancelled(job);
    exportMap.map.invalidateSize(true);
    await waitForTiles(exportMap.map, exportMap.tileLayer);
    await sleep(150);
    throwIfCancelled(job);

    const canvas = await window.html2canvas(exportMap.mapEl, {
      backgroundColor: "#ffffff",
      useCORS: true,
      allowTaint: false,
      logging: false,
      width: EXPORT_SIZE.width,
      height: EXPORT_SIZE.height
    });
    const image = canvas.toDataURL("image/jpeg", 0.82);

    doc.addPage("a4", "landscape");
    addPageHeader(doc, layout, header, job.page + 1);
    doc.addImage(image, "JPEG", layout.margin, layout.mapTop, layout.mapWidth, layout.mapHeight);
    addPageFooter(doc, layout);
    canvas.width = 1;
    canvas.height = 1;

    await yieldExportUI();
  }

  function addTitlePage(doc, layout, chapters, total) {
    const now = formatDate(new Date());
    addPageHeader(doc, layout, {
      title: "Risiko-Bericht Deutschland",
      subtitle: "Mehrseitiger Kartenbericht militärischer Anlagen",
      meta: "Titelseite"
    }, 1);

    doc.setTextColor(122, 13, 13);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(28);
    doc.text("Risiko-Bericht Deutschland", layout.margin, 118);

    doc.setTextColor(55, 55, 55);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(12);
    doc.text("Potenzielle Gefahrenbereiche im Kriegsfall - Informationsdokument", layout.margin, 145);
    doc.text("Erstellt: " + now, layout.margin, 168);
    doc.text("Gesamtumfang: " + total + " Objekt(e)", layout.margin, 188);

    doc.setTextColor(20, 20, 20);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.text("Inhaltsübersicht", layout.margin, 235);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10.5);
    let y = 260;
    chapters.forEach(function (chapter, index) {
      if (y > 515) {
        addPageFooter(doc, layout);
        doc.addPage("a4", "landscape");
        addPageHeader(doc, layout, {
          title: "Risiko-Bericht Deutschland",
          subtitle: "Inhaltsübersicht",
          meta: "Fortsetzung"
        }, doc.getNumberOfPages());
        y = 82;
      }
      doc.text(
        (index + 1) + ". " + chapter.label + " - " + chapter.features.length +
          " Objekt(e), " + chapter.groups.length + " Kreis(e)",
        layout.margin,
        y
      );
      y += 17;
    });

    addPageFooter(doc, layout);
  }

  function addPageHeader(doc, layout, header, pageNumber) {
    doc.setFillColor(122, 13, 13);
    doc.rect(0, 0, layout.pageWidth, 42, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text(header.title, layout.margin, 24);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(header.subtitle, layout.margin, 37);
    doc.text(header.meta + " - Seite " + pageNumber, layout.pageWidth - layout.margin, 24, { align: "right" });
  }

  function addPageFooter(doc, layout) {
    doc.setDrawColor(185, 185, 185);
    doc.line(layout.margin, layout.pageHeight - 38, layout.pageWidth - layout.margin, layout.pageHeight - 38);
    doc.setTextColor(80, 80, 80);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.text(FOOTER_TEXT, layout.margin, layout.pageHeight - 22, {
      maxWidth: layout.pageWidth - layout.margin * 2
    });
  }

  function pageLayout(doc) {
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 28;
    const mapTop = 58;
    const footerReserve = 52;
    return {
      pageWidth: pageWidth,
      pageHeight: pageHeight,
      margin: margin,
      mapTop: mapTop,
      mapWidth: pageWidth - margin * 2,
      mapHeight: pageHeight - mapTop - footerReserve
    };
  }

  function createProgressOverlay(job) {
    const overlay = document.createElement("div");
    overlay.className = "pdf-export-overlay";
    overlay.innerHTML =
      '<div class="pdf-export-dialog" role="dialog" aria-modal="true" aria-live="polite">' +
        '<div class="pdf-export-title">PDF-Bericht wird erzeugt</div>' +
        '<div class="pdf-export-status">Vorbereitung ...</div>' +
        '<div class="pdf-export-progress"><span></span></div>' +
        '<button class="pdf-export-cancel" type="button">Abbrechen</button>' +
      '</div>';
    overlay.querySelector("button").addEventListener("click", function () {
      job.cancelled = true;
      updateProgress(overlay, "Export wird abgebrochen ...", null);
    });
    document.body.appendChild(overlay);
    return overlay;
  }

  function updateProgress(overlay, text, pct) {
    if (!overlay) return;
    const status = overlay.querySelector(".pdf-export-status");
    const bar = overlay.querySelector(".pdf-export-progress span");
    if (status) status.textContent = text;
    if (bar && pct != null) bar.style.width = Math.max(0, Math.min(100, pct)) + "%";
  }

  function setExportButtonBusy(busy) {
    const btn = document.getElementById("export-pdf");
    if (!btn) return;
    btn.disabled = busy;
    btn.classList.toggle("is-busy", busy);
  }

  function waitForTiles(exportLeafletMap, tileLayer) {
    exportLeafletMap.invalidateSize(true);
    return Promise.race([
      new Promise(function (resolve) {
        if (!tileLayer || !tileLayer._loading) {
          setTimeout(resolve, 250);
          return;
        }
        tileLayer.once("load", function () { setTimeout(resolve, 100); });
      }),
      sleep(2500)
    ]);
  }

  function progressFor(chapterIndex, chapterCount, itemIndex, itemCount) {
    const base = 10;
    const span = 88;
    const chapterProgress = (chapterIndex + (itemIndex / Math.max(1, itemCount))) / Math.max(1, chapterCount);
    return Math.round(base + chapterProgress * span);
  }

  function geometryBBox(geometry) {
    if (!geometry) return null;
    const bbox = [Infinity, Infinity, -Infinity, -Infinity];
    scanCoords(geometry.coordinates, bbox);
    if (!Number.isFinite(bbox[0])) return null;
    return bbox;
  }

  function scanCoords(coords, bbox) {
    if (!Array.isArray(coords)) return;
    if (typeof coords[0] === "number" && typeof coords[1] === "number") {
      bbox[0] = Math.min(bbox[0], coords[0]);
      bbox[1] = Math.min(bbox[1], coords[1]);
      bbox[2] = Math.max(bbox[2], coords[0]);
      bbox[3] = Math.max(bbox[3], coords[1]);
      return;
    }
    coords.forEach(function (item) { scanCoords(item, bbox); });
  }

  function pointInBBox(lon, lat, bbox) {
    return lon >= bbox[0] && lon <= bbox[2] && lat >= bbox[1] && lat <= bbox[3];
  }

  function formatDate(d) {
    const pad = function (n) { return n < 10 ? "0" + n : String(n); };
    return pad(d.getDate()) + "." + pad(d.getMonth() + 1) + "." + d.getFullYear() +
      ", " + pad(d.getHours()) + ":" + pad(d.getMinutes()) + " Uhr";
  }

  function sleep(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function yieldExportUI() {
    if (typeof yieldToUI === "function") return yieldToUI();
    return sleep(0);
  }

  function throwIfCancelled(job) {
    if (job && job.cancelled) {
      const err = new Error("Export abgebrochen");
      err.name = "ExportCancelled";
      throw err;
    }
  }
})();
