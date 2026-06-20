/*
 * Zentrale Konfiguration der Risiko-Karte.
 * Alles, was man ohne Code-Logik anpassen moechte (Farben, Zoom, Kategorien,
 * Labels), liegt hier. Wird als globales CONFIG-Objekt bereitgestellt.
 */
const CONFIG = {
  // ----- Karte -----
  map: {
    center: [51.163, 10.447], // geografische Mitte Deutschlands
    zoom: 6,
    minZoom: 5,
    maxZoom: 18,
    preferCanvas: true // bessere Performance bei vielen Vektor-Flaechen
  },

  // ----- Hintergrundkacheln (OpenStreetMap) -----
  tiles: {
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-Mitwirkende (ODbL)',
    maxZoom: 19
  },

  baseLayers: {
    standard: {
      label: "Standard",
      url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-Mitwirkende (ODbL)',
      maxZoom: 19
    },
    satellite: {
      label: "Satellit",
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      attribution:
        'Kacheln &copy; Esri &mdash; Datenquellen: Esri, Maxar, Earthstar Geographics und weitere; Kartendaten &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-Mitwirkende (ODbL)',
      maxZoom: 19
    },
    terrain: {
      label: "Gelände",
      url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
      attribution:
        'Kartendarstellung &copy; <a href="https://opentopomap.org">OpenTopoMap</a>; Kartendaten &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-Mitwirkende (ODbL)',
      maxZoom: 17
    }
  },

  // ----- Datenquellen -----
  manifestUrl: "data/sources.json",
  dataDir: "data/",
  defaultRiskRadiusMeters: 1000,

  // ----- Community-Einreichungen (per E-Mail-Freigabe) -----
  // Nutzer koennen fehlende Standorte vorschlagen. Die Daten werden NICHT direkt
  // zur Karte hinzugefuegt, sondern per E-Mail (FormSubmit.co) an den Betreiber
  // gesendet, der sie nach Pruefung manuell in data/ uebernimmt.
  // Aktivierung: Die erste Einreichung loest eine Bestaetigungsmail von FormSubmit
  // aus – den Link darin einmal anklicken. Danach kommt jede Einreichung an.
  // E-Mail verbergen: Nach Aktivierung liefert FormSubmit einen Alias-String;
  // dann endpoint auf "https://formsubmit.co/ajax/<alias>" umstellen.
  submit: {
    enabled: true,
    endpoint: "https://formsubmit.co/ajax/maxassistent01@gmail.com",
    subject: "Neuer Standort-Vorschlag – Militärkarte"
  },

  // Filter fuer militaerische Anlagentypen in der Kartenoberflaeche.
  militarySubtypeFilters: [
    { id: "all", label: "Alle", subtypes: null },
    { id: "airfield", label: "Flugplätze", subtypes: ["airfield"] },
    { id: "barracks", label: "Kasernen", subtypes: ["barracks"] },
    { id: "training", label: "Übungsplätze", subtypes: ["training_area", "range", "obstacle_course"] },
    { id: "radar", label: "Radar / Funk", subtypes: ["radar_facility", "communications_facility"] },
    { id: "naval", label: "Häfen / Marine", subtypes: ["naval_base"] },
    { id: "hospital", label: "Krankenhäuser", subtypes: ["hospital"] },
    { id: "school", label: "Schulen", subtypes: ["school"] },
    { id: "depot", label: "Depots / Lager", subtypes: ["depot"] },
    { id: "fuel", label: "Tanklager", subtypes: ["fuel_depot"] },
    { id: "technical_test_center", label: "Wehrtechnische Dienststellen", subtypes: ["technical_test_center"] },
    { id: "office", label: "Dienststellen", subtypes: ["office", "research_facility", "support"] },
    { id: "other", label: "Sonstige", subtypes: ["base", "military_area", "danger_area", "checkpoint", "prison", "exclusion_zone", "missile_base", "apartments", "nuclear_explosion_site"] }
  ],

  // Kritische Infrastruktur: Anlagen mit einer Grundflaeche kleiner als dieser
  // Schwellwert (in m²) werden standardmaessig ausgeblendet. Der Nutzer kann sie
  // ueber eine Checkbox in der Kartenoberflaeche einblenden.
  smallInfrastructureThresholdSqm: 50,

  // Anzahl Features, die pro Chunk beim asynchronen Vektor-Layer-Build verarbeitet
  // werden. Kleinere Werte = reaktionsfaehigerer Browser, aber langsamerer Gesamtbau.
  vectorBuildChunkSize: 100,

  // Unterhalb dieser Zoomstufe: Heatmap + Kreis-Marker (Ueberblick).
  // Ab dieser Stufe: Anlagenkonturen (Detailansicht, ca. 15-km-Massstab).
  vectorZoomThreshold: 13,

  // ----- Kategorien (Zieltypen) -----
  // Pro Kategorie: Anzeigename + Farben. Spaeter einfach erweiterbar
  // (z. B. power_plant, infrastructure, ...).
  categories: {
    military: {
      label: "Militärische Anlage",
      zoneColor: "#c81e1e", // Rand der Gefahrenzone (Puffer)
      zoneFill: "#e23b3b", // Fuellung der Gefahrenzone
      zoneFillOpacity: 0.25,
      outlineColor: "#7a0d0d" // Kontur der eigentlichen Anlage
    },
    retained_military: {
      label: "Weitergenutzte Bundeswehr-Liegenschaft",
      zoneColor: "#1d4ed8",
      zoneFill: "#3b82f6",
      zoneFillOpacity: 0.35,
      outlineColor: "#1e3a8a"
    },
    defense_industry: {
      label: "Rüstungsindustrie",
      zoneColor: "#7f1d1d",
      zoneFill: "#f97316",
      zoneFillOpacity: 0.24,
      outlineColor: "#431407"
    },
    infrastructure: {
      label: "Strominfrastruktur",
      zoneColor: "#b45309",
      zoneFill: "#f59e0b",
      zoneFillOpacity: 0.25,
      outlineColor: "#7c4a06"
    },
    rail: {
      label: "Verkehrsinfrastruktur",
      zoneColor: "#2563eb",
      zoneFill: "#60a5fa",
      zoneFillOpacity: 0.22,
      outlineColor: "#1e3a8a"
    },
    port: {
      label: "Hafenanlage",
      zoneColor: "#0f766e",
      zoneFill: "#2dd4bf",
      zoneFillOpacity: 0.22,
      outlineColor: "#134e4a"
    },
    harbour: {
      label: "Hafenanlage",
      zoneColor: "#0f766e",
      zoneFill: "#2dd4bf",
      zoneFillOpacity: 0.22,
      outlineColor: "#134e4a"
    },
    transport: {
      label: "Verkehrsinfrastruktur",
      zoneColor: "#2563eb",
      zoneFill: "#60a5fa",
      zoneFillOpacity: 0.22,
      outlineColor: "#1e3a8a"
    }
  },

  // Fallback fuer unbekannte Kategorien
  fallbackCategory: {
    label: "Potenzielles Ziel",
    zoneColor: "#c81e1e",
    zoneFill: "#e23b3b",
    zoneFillOpacity: 0.25,
    outlineColor: "#7a0d0d"
  },

  // ----- Heatmap -----
  heat: {
    radius: 35,
    blur: 25,
    minOpacity: 0.35,
    max: 1.0,
    gradient: {
      0.2: "#ffe08a",
      0.4: "#ffae42",
      0.6: "#ff6b35",
      0.8: "#e23b3b",
      1.0: "#9b0000"
    }
  },

  // ----- Subtyp-Erkennung -----
  // Welche OSM-Tag-Schluessel je Kategorie den Subtyp liefern (erster Treffer gewinnt).
  subtypeTagKeys: {
    military: ["military"],
    infrastructure: [
      "power",
      "man_made",
      "utility",
      "amenity",
      "pipeline",
      "telecom",
      "industrial"
    ],
    defense_industry: ["industrial", "landuse", "office", "man_made"],
    rail: ["railway", "area:railway", "amenity", "industrial", "landuse"],
    port: [
      "industrial",
      "port",
      "port:type",
      "seamark:harbour:category",
      "landuse",
      "waterway",
      "water",
      "harbour",
      "amenity"
    ],
    _default: ["military", "power", "man_made", "amenity", "railway"]
  },

  // ----- Deutsche Labels fuer OSM-Subtypen (military=* und Infrastruktur) -----
  subtypeLabels: {
    // military=*
    base: "Militärstützpunkt",
    barracks: "Kaserne",
    range: "Schießplatz / Übungsanlage",
    training_area: "Truppenübungsplatz",
    airfield: "Militärflugplatz",
    naval_base: "Marinestützpunkt",
    radar_facility: "Radaranlage",
    communications_facility: "Radar- / Funkanlage",
    bunker: "Bunker",
    depot: "Depot / Lager",
    obstacle_course: "Hindernisparcours",
    danger_area: "Gefahrengebiet",
    military_area: "Militärische Fläche",
    checkpoint: "Kontrollpunkt",
    office: "Militärische Dienststelle",
    research_facility: "Militärische Forschungs- / Prüfstelle",
    technical_test_center: "Wehrtechnische Dienststelle",
    school: "Bundeswehrschule / Ausbildungszentrum",
    support: "Unterstützungseinrichtung",
    shelter: "Schutzbau",
    prison: "Militärgefängnis",
    exclusion_zone: "Sperrgebiet",
    missile_base: "Raketenstellung",
    apartments: "Militärische Wohnanlage",
    nuclear_explosion_site: "Nukleares Testgelände",
    retained: "Weitergenutzte Liegenschaft",
    portfolio: "BImA-Portfolio-Liegenschaft",
    // Kritische Infrastruktur (power=*, man_made=*, amenity=* u. a.)
    plant: "Kraftwerk",
    generator: "Kraftwerk / Generator",
    substation: "Umspannwerk",
    transformer: "Transformator",
    water_works: "Wasserwerk",
    water_tower: "Wasserturm",
    reservoir: "Speicherbecken",
    storage_tank: "Speichertank",
    gasometer: "Gasspeicher",
    pumping_station: "Pumpwerk",
    wastewater_plant: "Klärwerk",
    communications_tower: "Kommunikationsturm",
    tower: "Turm / Mast",
    pipeline: "Pipeline",
    works: "Industrieanlage",
    hospital: "Krankenhaus",
    fuel_depot: "Treibstofflager",
    // Rüstungsindustrie
    "weapons industry": "Rüstungsindustrie",
    shipyard: "Werft",
    factory: "Fabrik",
    warehouse: "Lager / Logistik",
    industrial: "Industriefläche",
    commercial: "Gewerbefläche",
    company: "Unternehmensstandort",
    // Schieneninfrastruktur
    yard: "Rangier- / Güterbahnhof",
    station: "Bahnhof / Schienenknoten",
    station_area: "Bahnhofsbereich",
    container_terminal: "Containerterminal",
    cargo_terminal: "Güterterminal",
    railway: "Bahnfläche",
    // Hafeninfrastruktur
    port: "Hafen / Port",
    harbour: "Hafenanlage",
    dock: "Dock / Hafenbecken",
    cargo: "Güterhafen",
    roro: "RoRo-Terminal",
    bulk: "Massengut-Terminal",
    tanker: "Tank-/Ölhafen",
    container: "Containerterminal",
    inland_port: "Binnenhafen",
    inland: "Binnenhafen",
    yes: "Hafenanlage"
  }
};
