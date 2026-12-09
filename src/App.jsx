import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  CircleMarker,
  MapContainer,
  Polyline,
  Popup,
  TileLayer,
  ZoomControl,
  useMap,
  useMapEvents,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";
import "./App.css";
import kolongHeroImage from "./assets/danau-kaolin-belitung.jpg";
import { API_BASE_URL, apiRequest } from "./api.js";
import AuthPage from "./AuthPage.jsx";
import CitizenPortal from "./CitizenPortal.jsx";
import { riskColorFor, riskLabelFor } from "./mapMarkers.js";

const KOLONG_API_LIMIT = 10000;
const SIKOLONG_SOURCE_URL =
  "https://dpupr.bangka.go.id/sikolongpaten/dashboard-v9.html";
const WS_BANGKA_SOURCE_URL =
  "https://sda.pu.go.id/assets/uploads/files/2022_Pola%20PSDA%20WS%20Bangka.pdf";

function sourceUrlFor(row) {
  if (row.kode_sumber?.startsWith("sikolongpaten:")) return SIKOLONG_SOURCE_URL;
  if (row.kode_sumber?.startsWith("pola-psda-ws-bangka-")) return WS_BANGKA_SOURCE_URL;
  return null;
}

function pointOrigin(row) {
  if (row.kode_sumber?.startsWith("sikolongpaten:")) {
    return "Centroid turunan dari poligon, bukan titik survei.";
  }
  if (row.kode_sumber?.startsWith("pola-psda-ws-bangka-")) {
    return "Koordinat DMS ditranskripsikan dari tabel PDF; belum diverifikasi lapangan.";
  }
  return "";
}

function hasValidCoordinates(row) {
  const latitudeValue = typeof row.latitude === "string" ? row.latitude.trim() : row.latitude;
  const longitudeValue = typeof row.longitude === "string" ? row.longitude.trim() : row.longitude;
  if (latitudeValue === null || latitudeValue === undefined || latitudeValue === ""
    || longitudeValue === null || longitudeValue === undefined || longitudeValue === "") {
    return false;
  }
  const latitude = Number(latitudeValue);
  const longitude = Number(longitudeValue);
  return Number.isFinite(latitude) && latitude >= -90 && latitude <= 90
    && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180;
}

function FitMapToRows({ rows }) {
  const map = useMap();
  useEffect(() => {
    if (!rows.length) return;
    const bounds = rows.map((row) => [Number(row.latitude), Number(row.longitude)]);
    map.fitBounds(bounds, { padding: [24, 24], maxZoom: 10 });
  }, [map, rows]);
  return null;
}

const menuItems = [
  { name: "Dashboard", icon: "home" },
  { name: "Peta Kolong", icon: "pin" },
  { name: "Data Kolong", icon: "database" },
  { name: "Laporan Keselamatan", icon: "alert" },
  { name: "Potensi Pemanfaatan", icon: "sprout" },
  { name: "Jalur Akses", icon: "route" },
  { name: "Statistik", icon: "chart" },
  { name: "Pengguna Masyarakat", icon: "users" },
  { name: "Informasi Keselamatan", icon: "info" },
];

const iconPaths = {
  home: <><path d="m3 10 9-7 9 7" /><path d="M5 9v11h14V9M9 20v-6h6v6" /></>,
  pin: <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
  database: <><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" /></>,
  alert: <><path d="m12 3 10 18H2L12 3Z" /><path d="M12 9v5m0 3h.01" /></>,
  sprout: <><path d="M12 21v-9" /><path d="M12 12C8 12 5 9 5 5c4 0 7 2 7 7Zm0 2c0-4 3-7 7-7 0 4-2 7-7 7Z" /><path d="M8 21h8" /></>,
  route: <><circle cx="6" cy="18" r="2" /><circle cx="18" cy="6" r="2" /><path d="M8 18h5a3 3 0 0 0 3-3V9a3 3 0 0 1 3-3" /></>,
  chart: <><path d="M4 19V5m0 14h17" /><path d="m7 15 4-4 3 2 6-7" /></>,
  users: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-1a6 6 0 0 1 12 0v1Zm13-10a3 3 0 1 0-1-5.8M18 14a5 5 0 0 1 3 5v1" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-8h.01" /></>,
  waves: <><path d="M3 9c2.2 0 2.2-2 4.5-2S9.8 9 12 9s2.3-2 4.5-2S18.8 9 21 9M3 14c2.2 0 2.2-2 4.5-2s2.3 2 4.5 2 2.3-2 4.5-2 2.3 2 4.5 2M3 19c2.2 0 2.2-2 4.5-2s2.3 2 4.5 2 2.3-2 4.5-2 2.3 2 4.5 2" /></>,
  warning: <><path d="M12 3 22 21H2L12 3Z" /><path d="M12 9v5m0 3h.01" /></>,
  report: <><path d="M7 3h8l5 5v13H7z" /><path d="M15 3v5h5m-9 5h5m-5 4h5" /></>,
  leaf: <><path d="M20 4c-9 0-15 4-15 11a5 5 0 0 0 5 5c7 0 11-7 10-16Z" /><path d="M5 20c2-4 5-7 10-10" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 10h18" /></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12h4" /></>,
  arrow: <><path d="M5 12h14m-6-6 6 6-6 6" /></>,
  map: <><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Z" /><path d="M9 3v15m6-12v15" /></>,
};

function Icon({ name, size = 20, strokeWidth = 1.8 }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      {iconPaths[name] || iconPaths.leaf}
    </svg>
  );
}

function MapRiskLegend({ markerCount }) {
  return (
    <div className="map-legend" aria-label="Legenda tingkat risiko">
      <strong>TINGKAT RISIKO</strong>
      <span><i className="low-dot" /> Rendah</span>
      <span><i className="medium-dot" /> Sedang</span>
      <span><i className="high-dot" /> Tinggi</span>
      <span><i className="unknown-dot" /> Belum dinilai</span>
      {markerCount !== undefined && <small>{formatNumber(markerCount)} marker tampil</small>}
    </div>
  );
}

function BotanicalSprig({ className = "" }) {
  return (
    <svg className={className} viewBox="0 0 116 160" fill="none" aria-hidden="true">
      <path d="M13 151C50 114 66 73 91 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M30 127C10 119 7 105 13 96c14 2 22 11 17 26Zm17-29C29 92 27 79 34 71c13 4 19 14 13 27Zm17-32C48 58 48 45 56 39c12 6 15 17 8 27Zm15-29c-8-12-5-23 4-27 10 8 11 18 2 28Z" fill="currentColor" fillOpacity=".76" />
      <path d="M35 118c13-13 25-16 34-10-2 13-13 20-34 10Zm19-33c13-13 25-15 33-8-3 13-14 19-33 8Zm18-31c11-12 22-13 29-5-4 12-14 17-29 5Z" fill="currentColor" fillOpacity=".45" />
    </svg>
  );
}

const resourceConfig = {
  kolong: {
    title: "Data Kolong",
    singular: "kolong",
    description: "Inventarisasi lokasi kolong bekas tambang.",
    fields: [
      ["nama", "Nama kolong", "text", true],
      ["kabupaten", "Kabupaten", "select", true, ["Bangka", "Bangka Barat", "Bangka Tengah", "Bangka Selatan", "Belitung", "Belitung Timur", "Pangkalpinang"]],
      ["kecamatan", "Kecamatan", "text", true],
      ["desa", "Desa / kelurahan", "text", false],
      ["latitude", "Latitude", "number", true],
      ["longitude", "Longitude", "number", true],
      ["luas_ha", "Luas (ha)", "number", false],
      ["kedalaman_m", "Kedalaman (m)", "number", false],
      ["kondisi", "Kondisi", "select", false, ["Baik", "Perlu pemantauan", "Tercemar", "Tidak diketahui"]],
      ["risiko", "Tingkat risiko", "select", true, ["Belum dinilai", "Rendah", "Sedang", "Tinggi"]],
      ["foto_url", "URL foto dokumentasi", "url", false],
      ["deskripsi", "Deskripsi", "textarea", false],
    ],
  },
  laporan: {
    title: "Laporan Keselamatan",
    singular: "laporan",
    description: "Tinjau dan kelola laporan keselamatan masyarakat.",
    fields: [
      ["judul", "Judul laporan", "text", true],
      ["nama_pelapor", "Nama pelapor", "text", false],
      ["kontak_pelapor", "Kontak pelapor", "text", false],
      ["tanggal_laporan", "Tanggal laporan", "date", true],
      ["lokasi_kejadian", "Lokasi kejadian", "text", true],
      ["latitude", "Latitude (opsional)", "number", false],
      ["longitude", "Longitude (opsional)", "number", false],
      ["status", "Status", "select", true, ["Menunggu", "Diproses", "Selesai"]],
      ["foto_url", "URL foto pendukung", "url", false],
      ["deskripsi", "Keterangan", "textarea", true],
    ],
  },
  potensi: {
    title: "Potensi Pemanfaatan",
    singular: "potensi",
    description: "Kelola peluang pemanfaatan kolong yang terdata.",
    fields: [
      ["kolong_id", "Kolong terkait", "kolong", false],
      ["nama", "Nama potensi", "text", true],
      ["jenis", "Jenis pemanfaatan", "select", true, ["Pariwisata", "Wisata Alam", "Perikanan", "Konservasi", "Irigasi / kebutuhan air", "Edukasi", "Edukasi Lingkungan", "Rehabilitasi Lingkungan", "Ruang Terbuka Hijau", "Sumber Daya Air", "Lainnya"]],
      ["status", "Status", "select", false, ["Perlu Kajian", "Kajian awal", "Dalam kajian", "Layak dikembangkan", "Tidak layak"]],
      ["is_published", "Publikasikan kepada masyarakat", "checkbox", false],
      ["deskripsi", "Deskripsi", "textarea", false],
    ],
  },
  jalur: {
    title: "Jalur Akses",
    singular: "jalur akses",
    description: "Kelola jalur jalan menuju kolong dengan menggambar lintasan pada peta.",
    fields: [
      ["kolong_id", "Kolong tujuan", "kolong", true],
      ["nama_jalan", "Nama jalan / akses", "text", true],
      ["jenis_jalan", "Jenis jalan", "select", false, ["Aspal", "Beton", "Tanah", "Jalan tambang", "Lainnya"]],
      ["kondisi", "Kondisi akses", "select", false, ["Baik", "Sedang", "Buruk", "Tidak diketahui"]],
      ["keterangan", "Keterangan akses", "textarea", false],
    ],
  },
};

async function loadWorkspaceData() {
  const result = await Promise.all([
    apiRequest("dashboard"),
    apiRequest("kolong", { params: { limit: KOLONG_API_LIMIT } }),
    apiRequest("laporan"),
    apiRequest("potensi"),
    apiRequest("jalur"),
  ]);
  const kolongPayload = result[1];
  if (!Array.isArray(kolongPayload.data) || !kolongPayload.meta
    || kolongPayload.meta.returned !== kolongPayload.data.length) {
    throw new Error("Format respons endpoint data kolong tidak valid.");
  }
  if (kolongPayload.meta.has_more) {
    throw new Error(`API hanya mengirim ${kolongPayload.data.length} dari ${kolongPayload.meta.total} data kolong. Periksa parameter limit dan muat ulang.`);
  }
  return result;
}

function formatDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" }).format(
    new Date(`${String(value).slice(0, 10)}T00:00:00`),
  );
}

function formatNumber(value) {
  return value == null ? "—" : Number(value).toLocaleString("id-ID", { maximumFractionDigits: 2 });
}

function App() {
  const [user, setUser] = useState(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [sessionError, setSessionError] = useState("");

  useEffect(() => {
    let active = true;
    apiRequest("auth", { params: { action: "current" } })
      .then((result) => {
        if (active) setUser(result.user);
      })
      .catch((error) => {
        if (active) setSessionError(error.message);
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });
    return () => { active = false; };
  }, []);

  const login = async (values) => {
    const result = await apiRequest("auth", {
      method: "POST",
      params: { action: "login" },
      body: values,
    });
    setSessionError("");
    setUser(result.user);
  };

  const register = async (values) => {
    const result = await apiRequest("auth", {
      method: "POST",
      params: { action: "register" },
      body: values,
    });
    setSessionError("");
    setUser(result.user);
  };

  const logout = async () => {
    await apiRequest("auth", { method: "POST", params: { action: "logout" }, body: {} });
    await apiRequest("auth", { params: { action: "current" } });
    setUser(null);
  };

  if (checkingSession) {
    return <main className="auth-loading" aria-live="polite">Memeriksa sesi Smart-Kolong...</main>;
  }
  if (user?.peran === "admin") return <AdminPortal user={user} onLogout={logout} />;
  if (user?.peran === "masyarakat") return <CitizenPortal user={user} onLogout={logout} />;
  return <AuthPage onLogin={login} onRegister={register} initialError={sessionError} />;
}

function AdminPortal({ user, onLogout }) {
  const [activeMenu, setActiveMenu] = useState("Dashboard");
  const [navigationIntent, setNavigationIntent] = useState({ menu: "Dashboard", filters: {}, revision: 0 });
  const [dashboard, setDashboard] = useState(null);
  const [kolong, setKolong] = useState([]);
  const [reports, setReports] = useState([]);
  const [potentials, setPotentials] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [kolongMeta, setKolongMeta] = useState(null);
  const [apiError, setApiError] = useState("");
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationPosition, setNotificationPosition] = useState(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const notificationButtonRef = useRef(null);

  const updateNotificationPosition = useCallback(() => {
    const button = notificationButtonRef.current;
    if (!button) return;

    const bounds = button.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const panelWidth = Math.min(280, viewportWidth - 32);
    const left = Math.max(
      16,
      Math.min(bounds.left + (bounds.width - panelWidth) / 2, viewportWidth - panelWidth - 16),
    );
    const belowTop = bounds.bottom + 9;
    const belowSpace = viewportHeight - belowTop - 12;
    const aboveSpace = bounds.top - 21;
    const openBelow = belowSpace >= 160 || belowSpace >= aboveSpace;
    const top = openBelow
      ? belowTop
      : Math.max(12, bounds.top - Math.min(160, aboveSpace) - 9);
    const availableHeight = openBelow ? belowSpace : aboveSpace;

    setNotificationPosition((current) => {
      const next = {
        top,
        left,
        maxHeight: Math.max(80, Math.min(420, viewportHeight * 0.7, availableHeight)),
      };
      return current?.top === next.top &&
        current?.left === next.left &&
        current?.maxHeight === next.maxHeight
        ? current
        : next;
    });
  }, []);

  useEffect(() => {
    if (!notificationsOpen) return undefined;
    window.addEventListener("resize", updateNotificationPosition);
    window.addEventListener("scroll", updateNotificationPosition, true);
    return () => {
      window.removeEventListener("resize", updateNotificationPosition);
      window.removeEventListener("scroll", updateNotificationPosition, true);
    };
  }, [notificationsOpen, updateNotificationPosition]);

  const refresh = useCallback(async () => {
    try {
      const [overview, lakeRows, reportRows, potentialRows, routeRows] = await loadWorkspaceData();
      setDashboard(overview);
      setKolong(lakeRows.data || []);
      setKolongMeta(lakeRows.meta);
      setReports(reportRows.data || []);
      setPotentials(potentialRows.data || []);
      setRoutes(routeRows.data || []);
      setApiError("");
      return true;
    } catch (error) {
      setApiError(error.message);
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  const handleRefresh = async () => {
    setLoading(true);
    const refreshed = await refresh();
    setNotice({
      type: refreshed ? "success" : "error",
      message: refreshed ? "Data berhasil disegarkan dari database." : "Penyegaran gagal. Periksa pesan koneksi API.",
    });
  };

  useEffect(() => {
    let active = true;
    const loadInitialData = async () => {
      try {
        const [overview, lakeRows, reportRows, potentialRows, routeRows] = await loadWorkspaceData();
        if (!active) return;
        setDashboard(overview);
        setKolong(lakeRows.data || []);
        setKolongMeta(lakeRows.meta);
        setReports(reportRows.data || []);
        setPotentials(potentialRows.data || []);
        setRoutes(routeRows.data || []);
      } catch (error) {
        if (active) setApiError(error.message);
      } finally {
        if (active) setLoading(false);
      }
    };
    loadInitialData();
    return () => { active = false; };
  }, []);

  const openMenu = (name, filters = {}) => {
    setActiveMenu(name);
    setNavigationIntent((current) => ({ menu: name, filters, revision: current.revision + 1 }));
    setNotificationsOpen(false);
    setProfileOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const saveResource = async (resource, row, id) => {
    const allowed = new Set([
      ...resourceConfig[resource].fields.map(([key]) => key),
      ...(resource === "jalur" ? ["points"] : []),
    ]);
    const body = Object.fromEntries(Object.entries(row).filter(([key]) => allowed.has(key)));
    await apiRequest(resource, {
      method: id ? "PUT" : "POST",
      id,
      body,
    });
    const refreshed = await refresh();
    const action = id ? "diperbarui" : "ditambahkan";
    setNotice({
      type: refreshed ? "success" : "warning",
      message: refreshed
        ? `${resourceConfig[resource].singular} berhasil ${action}.`
        : `${resourceConfig[resource].singular} berhasil ${action}, tetapi data terbaru gagal dimuat.`,
    });
  };

  const deleteResource = async (resource, id) => {
    await apiRequest(resource, { method: "DELETE", id });
    const refreshed = await refresh();
    setNotice({
      type: refreshed ? "success" : "warning",
      message: refreshed
        ? `${resourceConfig[resource].singular} berhasil dihapus.`
        : `${resourceConfig[resource].singular} berhasil dihapus, tetapi data terbaru gagal dimuat.`,
    });
  };

  const reviewReport = async (report, changes) => {
    await apiRequest("admin_review", {
      method: "PUT",
      id: report.id,
      body: {
        status: changes.status,
        terverifikasi: changes.terverifikasi,
        tanggapan_admin: changes.tanggapan_admin,
      },
    });
    const refreshed = await refresh();
    setNotice({
      type: refreshed ? "success" : "warning",
      message: refreshed ? "Tinjauan laporan berhasil disimpan." : "Tinjauan tersimpan, tetapi data terbaru gagal dimuat.",
    });
  };

  const updateReportStatus = async (report, status) => {
    await reviewReport(report, {
      status,
      terverifikasi: Boolean(Number(report.terverifikasi)),
      tanggapan_admin: report.tanggapan_admin || "",
    });
  };

  const titleCopy = {
    Dashboard: "Ringkasan kondisi kolong di Bangka Belitung.",
    "Peta Kolong": "Jelajahi lokasi yang sudah tercatat di basis data.",
    "Data Kolong": resourceConfig.kolong.description,
    "Laporan Keselamatan": resourceConfig.laporan.description,
    "Potensi Pemanfaatan": resourceConfig.potensi.description,
    "Jalur Akses": resourceConfig.jalur.description,
    Statistik: "Ringkasan statistik berdasarkan data MySQL.",
    "Pengguna Masyarakat": "Akun masyarakat yang terdaftar.",
    "Informasi Keselamatan": "Kelola informasi keselamatan yang dipublikasikan.",
  };
  const pendingReports = reports.filter((report) => report.status === "Menunggu");

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <BotanicalSprig className="sidebar-brand-sprig" />
        <div className="brand">
          <div className="brand-mark"><Icon name="waves" size={25} strokeWidth={2.2} /></div>
          <div className="brand-copy">
            <h2>Smart-Kolong</h2>
            <p>Geospatial Monitoring</p>
          </div>
        </div>
        <p className="sidebar-label">MENU UTAMA</p>
        <nav className="navigation" aria-label="Navigasi utama">
          {menuItems.map((item) => (
            <button
              key={item.name}
              className={`nav-item ${activeMenu === item.name ? "active" : ""}`}
              onClick={() => openMenu(item.name)}
            >
              <span className="nav-icon"><Icon name={item.icon} size={19} /></span>
              <span className="nav-text">{item.name}</span>
              {activeMenu === item.name && <span className="nav-arrow"><Icon name="arrow" size={16} /></span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-note">
            <BotanicalSprig className="sidebar-sprig" />
            <div className="help-icon"><Icon name="leaf" size={17} /></div>
            <div>
              <h4>Smart-Kolong</h4>
              <p>Monitoring lingkungan untuk Bangka Belitung yang lebih baik.</p>
            </div>
          </div>
          <div className="sidebar-status">
            <span className={`status-dot ${apiError ? "offline" : ""}`} />
            {apiError ? "API tidak terhubung" : "Sistem aktif"}
          </div>
        </div>
      </aside>

      <main className="main-content">
        <BotanicalSprig className="workspace-sprig" />
        <header className={`topbar ${activeMenu === "Dashboard" ? "dashboard-topbar" : ""}`}>
          <BotanicalSprig className="header-sprig" />
          <div className={`page-heading ${activeMenu === "Dashboard" ? "dashboard-page-heading" : ""}`}>
            {activeMenu === "Dashboard" && <div className="welcome-line">Selamat datang kembali di Smart-Kolong <span>👋</span></div>}
            {activeMenu !== "Dashboard" && <div className="breadcrumb">SMART-KOLONG <span>/</span> {activeMenu.toUpperCase()}</div>}
            <h1>{activeMenu}</h1>
            {activeMenu !== "Dashboard" && <p>{titleCopy[activeMenu]}</p>}
          </div>
          <div className="topbar-actions">
            <div className="header-action-wrap">
              <button
                type="button"
                className="topbar-bell"
                ref={notificationButtonRef}
                aria-label={`Notifikasi, ${pendingReports.length} laporan menunggu`}
                aria-expanded={notificationsOpen}
                aria-controls={notificationsOpen ? "safety-notification-popover" : undefined}
                onClick={() => {
                  if (notificationsOpen) setNotificationsOpen(false);
                  else {
                    updateNotificationPosition();
                    setNotificationsOpen(true);
                  }
                  setProfileOpen(false);
                }}
              >
                <Icon name="bell" size={18} />{pendingReports.length > 0 && <span className="notification-count">{pendingReports.length}</span>}
              </button>
              {notificationsOpen && notificationPosition && createPortal(
                <div
                  id="safety-notification-popover"
                  className="header-popover notification-popover"
                  style={{
                    top: `${notificationPosition.top}px`,
                    left: `${notificationPosition.left}px`,
                    maxHeight: `${notificationPosition.maxHeight}px`,
                  }}
                >
                  <strong>Notifikasi keselamatan</strong>
                  {pendingReports.length ? (
                    <>
                      <p>{pendingReports.length} laporan menunggu peninjauan.</p>
                      <button type="button" className="popover-action" onClick={() => {
                        setNotificationsOpen(false);
                        openMenu("Laporan Keselamatan", { status: "Menunggu" });
                      }}>
                        Buka laporan menunggu
                      </button>
                    </>
                  ) : <p>Tidak ada laporan berstatus Menunggu.</p>}
                </div>,
                document.body,
              )}
            </div>
            <button className="refresh-button" onClick={handleRefresh} disabled={loading}>
              <span className={loading ? "spin" : ""}>↻</span> Segarkan
            </button>
            <div className="header-action-wrap">
              <button
                type="button"
                className="profile"
                aria-expanded={profileOpen}
                aria-label="Buka informasi administrator"
                onClick={() => { setProfileOpen((open) => !open); setNotificationsOpen(false); }}
              >
                <span className="avatar">{user.nama?.slice(0, 1).toUpperCase() || "A"}</span>
                <span className="profile-copy"><strong>{user.nama}</strong><small>Administrator</small></span>
              </button>
              {profileOpen && (
                <div className="header-popover profile-popover">
                  <strong>{user.nama}</strong>
                  <p>{user.email}</p>
                  <p>Panel pengelolaan Smart-Kolong</p>
                  <small>Database aktif: smart_kolong</small>
                  <button type="button" className="popover-action" onClick={onLogout}>Keluar</button>
                </div>
              )}
            </div>
          </div>
        </header>

        {notice && <div className={`feedback-banner ${notice.type}`} role="status" aria-live="polite"><span>{notice.message}</span><button type="button" aria-label="Tutup notifikasi" onClick={() => setNotice(null)}>×</button></div>}
        {apiError && (
          <div className="api-alert" role="alert">
            <strong>Backend belum terhubung.</strong> {apiError}
            <span> Pastikan MySQL dan Apache aktif serta API tersedia di {API_BASE_URL}.</span>
          </div>
        )}

        {activeMenu === "Dashboard" && (
          <Dashboard
            data={dashboard}
            apiError={apiError}
            kolong={kolong}
            reports={reports}
            potentials={potentials}
            loading={loading}
            onNavigate={openMenu}
          />
        )}
        {activeMenu === "Peta Kolong" && <MapPage rows={kolong} meta={kolongMeta} loading={loading} apiError={apiError} />}
        {activeMenu === "Data Kolong" && (
          <ResourcePage
            key={navigationIntent.revision}
            resource="kolong"
            rows={kolong}
            initialFilters={navigationIntent.menu === "Data Kolong" ? navigationIntent.filters : {}}
            onSave={saveResource}
            onDelete={deleteResource}
          />
        )}
        {activeMenu === "Laporan Keselamatan" && (
          <>
            <ReportReviewPanel reports={reports} onSave={reviewReport} />
            <ResourcePage
              key={navigationIntent.revision}
              resource="laporan"
              rows={reports}
              initialFilters={navigationIntent.menu === "Laporan Keselamatan" ? navigationIntent.filters : {}}
              onSave={saveResource}
              onDelete={deleteResource}
              onStatusChange={updateReportStatus}
            />
          </>
        )}
        {activeMenu === "Potensi Pemanfaatan" && (
          <ResourcePage
            key={navigationIntent.revision}
            resource="potensi"
            rows={potentials}
            kolong={kolong}
            initialFilters={navigationIntent.menu === "Potensi Pemanfaatan" ? navigationIntent.filters : {}}
            onSave={saveResource}
            onDelete={deleteResource}
          />
        )}
        {activeMenu === "Jalur Akses" && (
          <>
            <ResourcePage resource="jalur" rows={routes} kolong={kolong} onSave={saveResource} onDelete={deleteResource} />
            <section className="panel route-map-panel">
              <PanelTitle title="Jaringan jalan & jalur akses" description="Jalan OpenStreetMap dan jalur akses yang digambar; bukan klaim kondisi lapangan." />
              <AccessMap kolong={kolong} routes={routes} height="500px" />
              <p className="route-data-note">
                {formatNumber(routes.filter((route) => route.osm_way_id).length)} ruas OSM ·{" "}
                {formatNumber(routes.filter((route) => !route.osm_way_id).length)} jalur akses terdaftar.
                {" "}Ruas OSM yang diimpor hanya jalan bernama bertipe primary, secondary, tertiary, residential, atau unclassified.
              </p>
              <div className="map-legend route-map-legend" aria-label="Legenda peta">
                <span><i className="route-kolong-dot" /> Lokasi kolong</span>
                <span><i className="road-primary-dot" /> Primary</span>
                <span><i className="road-secondary-dot" /> Secondary</span>
                <span><i className="road-tertiary-dot" /> Tertiary</span>
                <span><i className="road-residential-dot" /> Residential</span>
                <span><i className="road-unclassified-dot" /> Unclassified</span>
                <span><i className="route-access-dot" /> Jalur akses manual</span>
              </div>
            </section>
          </>
        )}
        {activeMenu === "Statistik" && <Statistics dashboard={dashboard} reports={reports} potentials={potentials} onNavigate={openMenu} />}
        {activeMenu === "Pengguna Masyarakat" && <CommunityUsersPage />}
        {activeMenu === "Informasi Keselamatan" && <SafetyInformationAdminPage />}

        <footer className="footer">© 2026 Smart-Kolong · SIG Monitoring Bangka Belitung</footer>
      </main>
    </div>
  );
}

function ReportReviewPanel({ reports, onSave }) {
  const [selected, setSelected] = useState(null);
  const [status, setStatus] = useState("Menunggu");
  const [verified, setVerified] = useState(false);
  const [response, setResponse] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const startReview = (report) => {
    setSelected(report);
    setStatus(report.status || "Menunggu");
    setVerified(Boolean(Number(report.terverifikasi)));
    setResponse(report.tanggapan_admin || "");
    setError("");
  };

  const saveReview = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onSave(selected, { status, terverifikasi: verified, tanggapan_admin: response });
      setSelected(null);
    } catch (saveError) {
      setError(saveError.message || "Tinjauan gagal disimpan.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="panel review-panel">
      <PanelTitle title="Verifikasi dan tanggapan" description="Laporan masyarakat hanya menjadi informasi terverifikasi setelah diperiksa administrator." />
      {reports.length ? (
        <div className="community-table-wrap">
          <table className="community-table">
            <thead><tr><th>Laporan</th><th>Tanggal</th><th>Status</th><th>Verifikasi</th><th>Aksi</th></tr></thead>
            <tbody>{reports.slice(0, 20).map((report) => (
              <tr key={report.id}>
                <td><strong>{report.judul}</strong><small>{report.nama_pelapor || "Pelapor tidak diketahui"} · {report.lokasi_kejadian}</small></td>
                <td>{formatDate(report.tanggal_laporan)}</td>
                <td><span className={`status-pill ${report.status === "Selesai" ? "done" : report.status === "Diproses" ? "progress" : "pending"}`}>{report.status}</span></td>
                <td>{Number(report.terverifikasi) === 1 ? "Terverifikasi" : "Belum diverifikasi"}</td>
                <td><button className="soft-button" type="button" onClick={() => startReview(report)}>Tinjau</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <EmptyState title="Belum ada laporan" text="Laporan masyarakat akan tampil di sini." />}

      {selected && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}>
          <form className="modal-card review-modal" onSubmit={saveReview}>
            <div className="modal-heading">
              <div><h2>Tinjau laporan</h2><p>{selected.judul} · {selected.nama_pelapor || "Pelapor tidak diketahui"}</p></div>
              <button type="button" className="modal-close" aria-label="Tutup" onClick={() => setSelected(null)}>×</button>
            </div>
            <p className="review-description">{selected.deskripsi}</p>
            <div className="form-grid">
              <label>Status
                <select value={status} onChange={(event) => setStatus(event.target.value)}>
                  <option>Menunggu</option><option>Diproses</option><option>Selesai</option>
                </select>
              </label>
              <label className="review-checkbox"><input type="checkbox" checked={verified} onChange={(event) => setVerified(event.target.checked)} /> Verifikasi informasi kejadian</label>
              <label className="field-wide">Tanggapan administrator
                <textarea rows="4" maxLength="8000" value={response} onChange={(event) => setResponse(event.target.value)} />
              </label>
            </div>
            {error && <div className="form-error" role="alert">{error}</div>}
            <div className="modal-actions">
              <button type="button" className="soft-button" onClick={() => setSelected(null)}>Batal</button>
              <button className="primary-button" disabled={saving}>{saving ? "Menyimpan..." : "Simpan tinjauan"}</button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}

function CommunityUsersPage() {
  const [users, setUsers] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    apiRequest("admin_users")
      .then((result) => {
        if (!active) return;
        setUsers(result.data || []);
        setTotal(Number(result.total || 0));
      })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return (
    <section className="panel community-admin-page">
      <PanelTitle title="Pengguna masyarakat" description={`${formatNumber(total)} akun terdaftar`} />
      {error && <div className="form-error" role="alert">{error}</div>}
      {loading ? <p className="table-state">Memuat daftar akun...</p> : users.length ? (
        <div className="community-table-wrap">
          <table className="community-table">
            <thead><tr><th>Nama</th><th>Username</th><th>Email</th><th>Nomor telepon</th><th>Terdaftar</th></tr></thead>
            <tbody>{users.map((person) => (
              <tr key={person.id}>
                <td><strong>{person.nama}</strong></td><td>{person.username}</td><td>{person.email}</td>
                <td>{person.nomor_telepon || "—"}</td><td>{formatDate(person.created_at)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <EmptyState title="Belum ada akun masyarakat" text="Akun yang mendaftar akan tampil di sini." />}
    </section>
  );
}

function SafetyInformationAdminPage() {
  const emptyForm = { judul: "", isi: "", tingkat: "Informasi", is_published: false };
  const [items, setItems] = useState([]);
  const [editing, setEditing] = useState(null);
  const [values, setValues] = useState(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = async () => {
    const result = await apiRequest("info");
    setItems(result.data || []);
  };

  useEffect(() => {
    let active = true;
    apiRequest("info")
      .then((result) => { if (active) setItems(result.data || []); })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await apiRequest("info", {
        method: editing ? "PUT" : "POST",
        id: editing || undefined,
        body: values,
      });
      await load();
      setEditing(null);
      setValues(emptyForm);
      setMessage("Informasi keselamatan berhasil disimpan.");
    } catch (saveError) {
      setError(saveError.message || "Informasi gagal disimpan.");
    } finally {
      setSaving(false);
    }
  };

  const edit = (item) => {
    setEditing(item.id);
    setValues({
      judul: item.judul,
      isi: item.isi,
      tingkat: item.tingkat,
      is_published: Boolean(Number(item.is_published)),
    });
    setError("");
    setMessage("");
  };

  const remove = async (item) => {
    if (!window.confirm(`Hapus informasi "${item.judul}"?`)) return;
    setError("");
    try {
      await apiRequest("info", { method: "DELETE", id: item.id });
      await load();
      setMessage("Informasi keselamatan berhasil dihapus.");
    } catch (deleteError) {
      setError(deleteError.message || "Informasi gagal dihapus.");
    }
  };

  return (
    <div className="info-admin-layout">
      <form className="panel info-admin-form" onSubmit={submit}>
        <PanelTitle title={editing ? "Edit informasi" : "Buat informasi keselamatan"} description="Informasi yang dipublikasikan akan terlihat oleh masyarakat." />
        <label>Judul<input value={values.judul} maxLength="180" onChange={(event) => setValues({ ...values, judul: event.target.value })} required /></label>
        <label>Tingkat
          <select value={values.tingkat} onChange={(event) => setValues({ ...values, tingkat: event.target.value })}>
            <option>Informasi</option><option>Peringatan</option><option>Darurat</option>
          </select>
        </label>
        <label>Isi informasi<textarea rows="6" maxLength="20000" value={values.isi} onChange={(event) => setValues({ ...values, isi: event.target.value })} required /></label>
        <label className="info-publish-toggle"><input type="checkbox" checked={values.is_published} onChange={(event) => setValues({ ...values, is_published: event.target.checked })} /> Publikasikan kepada masyarakat</label>
        {error && <div className="form-error" role="alert">{error}</div>}
        {message && <p className="success-message" role="status">{message}</p>}
        <div className="modal-actions">
          {editing && <button type="button" className="soft-button" onClick={() => { setEditing(null); setValues(emptyForm); }}>Batal</button>}
          <button className="primary-button" disabled={saving}>{saving ? "Menyimpan..." : editing ? "Simpan perubahan" : "Simpan informasi"}</button>
        </div>
      </form>
      <section className="panel info-admin-list">
        <PanelTitle title="Informasi tersimpan" description={`${items.length} item`} />
        {loading ? <p className="table-state">Memuat informasi...</p> : items.length ? items.map((item) => (
          <article className="info-admin-item" key={item.id}>
            <div><strong>{item.judul}</strong><span>{item.tingkat} · {Number(item.is_published) === 1 ? "Dipublikasikan" : "Draft"}</span><p>{item.isi}</p></div>
            <div className="row-actions"><button type="button" className="soft-button" onClick={() => edit(item)}>Edit</button><button type="button" className="soft-button danger-text" onClick={() => remove(item)}>Hapus</button></div>
          </article>
        )) : <EmptyState title="Belum ada informasi" text="Buat informasi untuk menerbitkan imbauan keselamatan resmi." />}
      </section>
    </div>
  );
}

function PanelTitle({ title, description, action }) {
  return (
    <div className="panel-header">
      <div className="heading-with-icon">
        <span className="panel-symbol">◈</span>
        <div><h3>{title}</h3><p>{description}</p></div>
      </div>
      {action}
    </div>
  );
}

function Dashboard({ data, apiError, kolong, reports, potentials, loading, onNavigate }) {
  const summary = data?.summary || {};
  const risks = data?.risk || { Rendah: 0, Sedang: 0, Tinggi: 0, "Belum dinilai": 0 };
  const riskCategories = [
    ["Rendah", "#42a477", "low-dot"],
    ["Sedang", "#e6b24e", "medium-dot"],
    ["Tinggi", "#dc6867", "high-dot"],
    ["Belum dinilai", "#9aa69c", "unknown-dot"],
  ];
  const riskTotal = riskCategories.reduce((total, [label]) => total + Number(risks[label] || 0), 0);
  let usedRiskPercent = 0;
  const riskSegments = riskCategories.map(([label, color, dot]) => {
    const percent = riskTotal ? Number(risks[label] || 0) / riskTotal * 100 : 0;
    const segment = { label, color, dot, percent, offset: -usedRiskPercent };
    usedRiskPercent += percent;
    return segment;
  });
  const cards = [
    ["Total Kolong", summary.kolong ?? (apiError ? "—" : 0), "Lokasi terdaftar", "waves", "green", "Data Kolong", {}],
    ["Risiko Tinggi", summary.risiko_tinggi ?? (apiError ? "—" : 0), "Perlu perhatian", "warning", "pink", "Data Kolong", { risiko: "Tinggi" }],
    ["Laporan Masuk", summary.laporan ?? (apiError ? "—" : 0), "Laporan masyarakat", "report", "orange", "Laporan Keselamatan", {}],
    ["Potensi Pemanfaatan", summary.potensi ?? (apiError ? "—" : 0), `${formatNumber(summary.kolong_berpotensi ?? 0)} kolong terindikasi sumber`, "sprout", "blue", "Potensi Pemanfaatan", {}],
    ["Pengguna Masyarakat", summary.pengguna_masyarakat ?? (apiError ? "—" : 0), "Akun terdaftar", "users", "green", "Pengguna Masyarakat", {}],
  ];
  const featuredPotential = potentials.find((row) => /danau kaolin air bara/i.test(row.nama || ""));
  const dashboardPotentials = featuredPotential
    ? [featuredPotential, ...potentials.filter((row) => row.id !== featuredPotential.id).slice(0, 3)]
    : potentials.slice(0, 4);
  return (
    <>
      <section className="stats">
        {cards.map(([label, value, note, icon, color, target, filters]) => (
          <button type="button" className={`stat-card ${color}`} key={label} onClick={() => onNavigate(target, filters)} aria-label={`${label}: ${typeof value === "number" ? formatNumber(value) : value}. Buka ${target}.`}>
            <div className="stat-icon"><Icon name={icon} size={22} strokeWidth={2} /></div>
            <div className="stat-copy"><p>{label}</p><h2>{typeof value === "number" ? formatNumber(value) : value}</h2><span>{note}</span></div>
            <BotanicalSprig className="stat-leaves" />
          </button>
        ))}
      </section>
      <section className="hero">
        <img className="hero-photo" src={kolongHeroImage} alt="Danau Kaolin, kolong bekas tambang timah di Belitung" />
        <div className="hero-overlay" />
        <BotanicalSprig className="hero-sprig" />
        <BotanicalSprig className="hero-sprig hero-sprig-right" />
        <div className="hero-content">
          <span className="hero-tag">SISTEM INFORMASI GEOSPASIAL</span>
          <h2>Monitoring Kolong<br />Bekas Tambang</h2>
          <p>Pantau, kelola, dan analisis kolong bekas tambang di wilayah Kepulauan Bangka Belitung.</p>
          <button className="hero-button" onClick={() => onNavigate("Peta Kolong")}>Lihat Peta Kolong <Icon name="arrow" size={16} /></button>
        </div>
        <div className="hero-location"><Icon name="pin" size={16} /> Kepulauan Bangka Belitung</div>
        <a className="hero-credit" href="https://commons.wikimedia.org/wiki/File:Danau_Kaolin.jpg" target="_blank" rel="noreferrer">Foto: Paninalone / Wikimedia Commons · CC BY-SA 4.0</a>
      </section>
      <section className="content-grid">
        <div className="panel map-panel">
          <PanelTitle title="Peta Sebaran Kolong" description="Wilayah Kepulauan Bangka Belitung" action={<button className="soft-button" onClick={() => onNavigate("Peta Kolong")}>Lihat Detail <Icon name="arrow" size={14} /></button>} />
          <MapView
            rows={kolong}
            height="250px"
            emptyMessage={loading ? "Memuat koordinat dari API..." : apiError ? "Data peta gagal dimuat dari API." : "Belum ada koordinat lokasi dari database."}
          />
          <MapRiskLegend />
          <div className="map-footer"><span>© OpenStreetMap contributors</span><span>{formatNumber(kolong.length)} titik dari basis data</span></div>
        </div>
        <div className="panel risk-panel">
          <BotanicalSprig className="panel-sprig" />
          <PanelTitle title="Informasi Risiko" description="Distribusi tingkat risiko kolong" />
          <div className="risk-content">
            <div className="donut">
              <svg className="donut-chart" viewBox="0 0 120 120" role="group" aria-label="Diagram distribusi risiko; pilih segmen untuk melihat data">
                <circle className="donut-track" cx="60" cy="60" r="44" />
                {riskSegments.filter((segment) => segment.percent > 0).map((segment) => (
                  <circle
                    key={segment.label}
                    className="donut-segment"
                    cx="60"
                    cy="60"
                    r="44"
                    pathLength="100"
                    fill="none"
                    stroke={segment.color}
                    strokeDasharray={`${segment.percent} 100`}
                    strokeDashoffset={segment.offset}
                    transform="rotate(-90 60 60)"
                    role="button"
                    tabIndex={0}
                    aria-label={`${segment.label}: ${formatNumber(risks[segment.label] || 0)} kolong`}
                    onClick={() => onNavigate("Data Kolong", { risiko: segment.label })}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onNavigate("Data Kolong", { risiko: segment.label });
                      }
                    }}
                  />
                ))}
              </svg>
              <div className="donut-center"><strong>{data ? formatNumber(summary.kolong ?? riskTotal) : "—"}</strong><span>Total kolong</span></div>
            </div>
            <div className="risk-legend">
              {riskCategories.map(([label, , dot]) => (
                <button type="button" key={label} onClick={() => onNavigate("Data Kolong", { risiko: label })} aria-label={`Tampilkan kolong dengan risiko ${label}`}>
                  <span className={`risk-dot ${dot}`} /><span>{label === "Belum dinilai" ? label : `Risiko ${label}`}</span><strong>{data ? formatNumber(risks[label] || 0) : apiError ? "—" : 0}</strong>
                </button>
              ))}
            </div>
          </div>
          <div className="risk-note"><span><Icon name="alert" size={17} /></span><p>{loading ? "Memuat distribusi risiko..." : apiError ? "Statistik risiko belum tersedia karena backend tidak terhubung." : `${formatNumber(risks["Belum dinilai"] || 0)} lokasi belum memiliki klasifikasi risiko.`}</p></div>
        </div>
      </section>
      <section className="bottom-grid">
        <div className="panel dashboard-bottom-card">
          <PanelTitle title="Laporan Keselamatan Terbaru" description="Informasi laporan dari masyarakat" action={<button className="soft-button" onClick={() => onNavigate("Laporan Keselamatan")}>Lihat Semua <Icon name="arrow" size={14} /></button>} />
          {reports.length ? <div className="compact-list">{reports.slice(0, 4).map((row) => <div className="compact-row" key={row.id}><div className="list-avatar warning"><Icon name="alert" size={17} /></div><div className="compact-copy"><strong>{row.judul}</strong><span>{row.lokasi_kejadian} · {formatDate(row.tanggal_laporan)}</span></div><StatusBadge value={row.status} /></div>)}</div> : <DashboardEmpty icon="report" title="Belum ada laporan" text="Laporan keselamatan yang masuk akan muncul di sini." />}
        </div>
        <div className="panel dashboard-bottom-card">
          <PanelTitle title="Event & Potensi" description="Kegiatan dan potensi pemanfaatan kolong" action={<button className="soft-button" onClick={() => onNavigate("Potensi Pemanfaatan")}>Lihat Semua <Icon name="arrow" size={14} /></button>} />
          {potentials.length ? <div className="compact-list">{dashboardPotentials.map((row) => <button type="button" className="compact-row clickable-compact-row" key={row.id} onClick={() => onNavigate("Potensi Pemanfaatan", { search: row.nama })} aria-label={`Buka potensi ${row.nama}`}>
            <span className="list-avatar leaf"><Icon name="sprout" size={17} /></span>
            <span className="compact-copy"><strong>{row.nama}{row.id === featuredPotential?.id ? " · Potensi unggulan" : ""}</strong><span>{row.jenis} · {row.kolong_nama || "Lokasi belum ditautkan"}</span></span>
            <StatusBadge value={row.status || "Kajian awal"} />
          </button>)}</div> : <DashboardEmpty icon="calendar" title="Belum ada event atau potensi" text="Informasi akan tampil setelah kegiatan atau rencana pemanfaatan tercatat." />}
        </div>
      </section>
    </>
  );
}

function DashboardEmpty({ icon, title, text }) {
  return (
    <div className="dashboard-empty">
      <div className="empty-art"><span className="empty-art-orbit" /><Icon name={icon} size={32} strokeWidth={1.5} /><BotanicalSprig className="empty-sprig" /></div>
      <div><strong>{title}</strong><p>{text}</p></div>
    </div>
  );
}

function MapView({
  rows,
  height = "500px",
  zoomSnap = 1,
  onSelect,
  emptyMessage = "Belum ada koordinat lokasi dari database.",
}) {
  const mappedRows = useMemo(() => rows.filter(hasValidCoordinates), [rows]);
  return (
    <div className="map-container" style={{ height }}>
      <MapContainer center={[-2.35, 106.1]} zoom={7} zoomSnap={zoomSnap} scrollWheelZoom zoomControl={false} preferCanvas className="leaflet-map">
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <ZoomControl position="topright" />
        <FitMapToRows rows={mappedRows} />
        {mappedRows.map((row) => (
          <CircleMarker
            key={row.id}
            center={[Number(row.latitude), Number(row.longitude)]}
            radius={4}
            eventHandlers={{ click: () => onSelect?.(row) }}
            pathOptions={{ color: "#fff", weight: 1, fillColor: riskColorFor(row.risiko), fillOpacity: 0.88 }}
          >
            <Popup>
              <strong>{row.nama}</strong><br />
              Wilayah: {[row.kabupaten || row.kolong_nama, row.kecamatan, row.desa].filter(Boolean).join(" · ") || "Belum diisi"}<br />
              Koordinat: {row.latitude}, {row.longitude}<br />
              Risiko: {riskLabelFor(row.risiko)}
              {row.jenis_kolong && <><br />Potensi sumber: {row.jenis_kolong}</>}
              {row.koordinat_sumber && <><br />Koordinat sumber: {row.koordinat_sumber}</>}
              {pointOrigin(row) && <><br />{pointOrigin(row)}</>}
              {row.tingkat_verifikasi && <><br />Verifikasi: {row.tingkat_verifikasi}</>}
              {sourceUrlFor(row) && <><br /><a href={sourceUrlFor(row)} target="_blank" rel="noreferrer">Sumber data ({row.tahun_data || "—"})</a></>}
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
      {!mappedRows.length && <div className="map-empty">{emptyMessage}</div>}
    </div>
  );
}

function MapClickToAddPoints({ onPointsChange }) {
  useMapEvents({
    click(event) {
      onPointsChange((current) => current.length >= 2000
        ? current
        : [...current, { latitude: event.latlng.lat, longitude: event.latlng.lng }]);
    },
  });
  return null;
}

function FocusMapOnKolong({ row }) {
  const map = useMap();
  const latitude = row ? Number(row.latitude) : null;
  const longitude = row ? Number(row.longitude) : null;
  const kolongId = row?.id;
  useEffect(() => {
    if (latitude !== null && longitude !== null) {
      map.setView([latitude, longitude], 12);
    }
  }, [kolongId, latitude, longitude, map]);
  return null;
}

function AccessMap({
  kolong,
  routes = [],
  height = "500px",
  selectedKolongId = "",
  draftPoints,
  onDraftPointsChange,
}) {
  const validKolong = useMemo(() => kolong.filter(hasValidCoordinates), [kolong]);
  const selectedKolong = useMemo(
    () => validKolong.find((row) => String(row.id) === String(selectedKolongId)),
    [selectedKolongId, validKolong],
  );
  const savedRoutes = useMemo(() => routes.map((route) => ({
    ...route,
    points: (route.points || [])
      .filter(hasValidCoordinates)
      .sort((left, right) => Number(left.urutan) - Number(right.urutan)),
  })).filter((route) => route.points.length >= 2), [routes]);
  const boundsRows = useMemo(
    () => [...validKolong, ...savedRoutes.flatMap((route) => route.points)],
    [savedRoutes, validKolong],
  );
  const isDrawing = Boolean(onDraftPointsChange);
  const drawingPoints = draftPoints || [];

  return (
    <div className="access-map-layout">
      <div className="map-container access-map-container" style={{ height }}>
        <MapContainer
          center={selectedKolong ? [Number(selectedKolong.latitude), Number(selectedKolong.longitude)] : [-2.35, 106.1]}
          zoom={selectedKolong ? 12 : 7}
          zoomSnap={0.25}
          scrollWheelZoom
          doubleClickZoom={!isDrawing}
          zoomControl={false}
          preferCanvas
          className="leaflet-map"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <ZoomControl position="topright" />
          {!isDrawing && <FitMapToRows rows={boundsRows} />}
          {selectedKolong && <FocusMapOnKolong row={selectedKolong} />}
          {!isDrawing && validKolong.map((row) => (
            <CircleMarker
              key={`kolong-${row.id}`}
              center={[Number(row.latitude), Number(row.longitude)]}
              radius={4}
              bubblingMouseEvents={false}
              pathOptions={{ color: "#fff", weight: 1, fillColor: riskColorFor(row.risiko), fillOpacity: 0.88 }}
            >
              <Popup>
                <strong>{row.nama}</strong><br />
                Wilayah: {[row.kabupaten, row.kecamatan, row.desa].filter(Boolean).join(" · ") || "Belum diisi"}<br />
                Koordinat: {row.latitude}, {row.longitude}<br />
                Risiko: {riskLabelFor(row.risiko)}
              </Popup>
            </CircleMarker>
          ))}
          {savedRoutes.map((route) => (
            <Polyline
              key={`route-${route.id}`}
              positions={route.points.map((point) => [Number(point.latitude), Number(point.longitude)])}
              pathOptions={{ color: accessRoadColor(route), weight: route.osm_way_id ? 3 : 5, opacity: route.osm_way_id ? 0.78 : 0.95 }}
            >
              <Popup>
                <strong>{route.nama_jalan}</strong>
                <br />Jenis jalan: {route.jenis_jalan || "Tidak diketahui"}
                <br />Kondisi: {route.kondisi || (route.osm_way_id ? "Belum diverifikasi" : "Tidak diketahui")}
                <br />Kolong tujuan: {route.kolong_nama || "Tidak ditautkan"}
                {route.sumber_data && <><br />Sumber: {route.sumber_data}</>}
                {route.tanggal_pengambilan && <><br />Diambil: {formatDate(route.tanggal_pengambilan)}</>}
                {route.osm_timestamp && <><br />Snapshot OSM: {formatDate(route.osm_timestamp)}</>}
                {route.osm_way_id && <><br /><a href={`https://www.openstreetmap.org/way/${route.osm_way_id}`} target="_blank" rel="noreferrer">Buka way {route.osm_way_id} di OpenStreetMap</a></>}
              </Popup>
            </Polyline>
          ))}
          {selectedKolong && (
            <CircleMarker
              center={[Number(selectedKolong.latitude), Number(selectedKolong.longitude)]}
              radius={7}
              bubblingMouseEvents={false}
              pathOptions={{ color: "#fff", weight: 2, fillColor: riskColorFor(selectedKolong.risiko), fillOpacity: 1 }}
            >
              <Popup>
                Tujuan kolong: {selectedKolong.nama}<br />
                Wilayah: {[selectedKolong.kabupaten, selectedKolong.kecamatan, selectedKolong.desa].filter(Boolean).join(" · ") || "Belum diisi"}<br />
                Koordinat: {selectedKolong.latitude}, {selectedKolong.longitude}<br />
                Risiko: {riskLabelFor(selectedKolong.risiko)}
              </Popup>
            </CircleMarker>
          )}
          {drawingPoints.length >= 2 && (
            <Polyline
              positions={drawingPoints.map((point) => [Number(point.latitude), Number(point.longitude)])}
              pathOptions={{ color: "#d09528", weight: 5, opacity: 0.9 }}
            />
          )}
          {drawingPoints.map((point, index) => (
            <CircleMarker
              key={`draft-${index}`}
              center={[Number(point.latitude), Number(point.longitude)]}
              radius={5}
              bubblingMouseEvents={false}
              pathOptions={{ color: "#fff", weight: 2, fillColor: "#d09528", fillOpacity: 1 }}
            >
              <Popup>Titik jalur {index + 1}</Popup>
            </CircleMarker>
          ))}
          {isDrawing && <MapClickToAddPoints onPointsChange={onDraftPointsChange} />}
        </MapContainer>
      </div>
      <MapRiskLegend />
    </div>
  );
}

function accessRoadColor(route) {
  if (!route.osm_way_id) return "#d09528";
  return {
    primary: "#d77c36",
    secondary: "#517da8",
    tertiary: "#9270ac",
    residential: "#478b68",
    unclassified: "#60a18a",
  }[route.jenis_jalan] || "#718078";
}

function MapPage({ rows, meta, loading, apiError }) {
  const [search, setSearch] = useState("");
  const [region, setRegion] = useState("");
  const [risk, setRisk] = useState("");
  const [selected, setSelected] = useState(null);
  const regions = useMemo(() => [...new Set(rows.map((row) => row.kabupaten).filter(Boolean))].sort(), [rows]);
  const filtered = useMemo(() => rows.filter((row) =>
    `${row.nama || ""} ${row.kabupaten || ""} ${row.kecamatan || ""}`.toLowerCase().includes(search.toLowerCase()) &&
    (!region || row.kabupaten === region) && (!risk || row.risiko === risk),
  ), [rows, search, region, risk]);
  const validCoordinateCount = useMemo(() => rows.filter(hasValidCoordinates).length, [rows]);
  const visibleMarkerCount = useMemo(() => filtered.filter(hasValidCoordinates).length, [filtered]);
  const totalRecords = Number.isFinite(Number(meta?.total)) ? Number(meta.total) : rows.length;
  const emptyMessage = loading
    ? "Memuat data kolong dari API..."
    : apiError
      ? "Lokasi belum dapat dimuat. Lihat pesan backend di bagian atas."
      : filtered.length
        ? "Hasil filter tidak memiliki koordinat yang valid."
        : rows.length
          ? "Tidak ada lokasi sesuai pencarian atau filter."
          : "Belum ada data koordinat di database.";
  return (
    <div className="map-page-layout">
      <section className="panel map-explorer">
        <PanelTitle title="Peta interaktif kolong" description="Pencarian dan filter hanya berlaku pada data yang tersedia." />
        <div className="filter-bar map-filters">
          <input aria-label="Cari lokasi" placeholder="Cari nama atau kecamatan..." value={search} onChange={(event) => setSearch(event.target.value)} />
          <select aria-label="Filter kabupaten" value={region} onChange={(event) => setRegion(event.target.value)}><option value="">Semua kabupaten</option>{regions.map((item) => <option key={item}>{item}</option>)}</select>
          <select aria-label="Filter risiko" value={risk} onChange={(event) => setRisk(event.target.value)}><option value="">Semua risiko</option>{["Rendah", "Sedang", "Tinggi", "Belum dinilai"].map((item) => <option key={item}>{item}</option>)}</select>
        </div>
        <div className="map-data-summary" aria-live="polite">
          <span><small>Data API diterima</small><strong>{loading ? "Memuat..." : `${formatNumber(rows.length)} / ${formatNumber(totalRecords)}`}</strong></span>
          <span><small>Koordinat valid</small><strong>{formatNumber(validCoordinateCount)}</strong></span>
          <span><small>Marker tampil</small><strong>{formatNumber(visibleMarkerCount)}</strong></span>
        </div>
        <MapView rows={filtered} onSelect={setSelected} emptyMessage={emptyMessage} />
        <MapRiskLegend markerCount={visibleMarkerCount} />
      </section>
      <aside className="panel map-details">
        <PanelTitle title="Detail lokasi" description={selected ? "Informasi dari data kolong" : "Pilih marker pada peta"} />
        {selected ? <DetailCard row={selected} /> : <EmptyState title="Belum ada lokasi dipilih" text="Klik marker di peta untuk melihat detail. Data koordinat tidak diisi dengan titik demonstrasi." />}
        <div className="location-results"><strong>Lokasi terdata ({filtered.length})</strong>{filtered.length ? filtered.slice(0, 50).map((row) => <button className={`location-row ${selected?.id === row.id ? "selected" : ""}`} key={row.id} onClick={() => setSelected(row)}><span className={`risk-dot ${row.risiko === "Tinggi" ? "high-dot" : row.risiko === "Sedang" ? "medium-dot" : row.risiko === "Rendah" ? "low-dot" : "unknown-dot"}`} /><span><b>{row.nama}</b><small>{row.kabupaten || "Wilayah belum diisi"}</small></span><i>›</i></button>) : <p className="muted small">Tidak ada lokasi sesuai filter.</p>}{filtered.length > 50 && <p className="muted small">Menampilkan 50 lokasi pertama. Gunakan pencarian untuk menemukan lokasi lainnya.</p>}</div>
      </aside>
    </div>
  );
}

function DetailCard({ row }) {
  const sourceUrl = sourceUrlFor(row);
  return (
    <div className="detail-card">
      {row.foto_url && <img src={row.foto_url} alt={`Dokumentasi ${row.nama}`} />}
      <h4>{row.nama}</h4>
      <StatusBadge value={`Risiko ${row.risiko || "Belum dinilai"}`} />
      <dl>
        <dt>Kabupaten</dt><dd>{row.kabupaten || "—"}</dd>
        <dt>Kecamatan / desa</dt><dd>{[row.kecamatan, row.desa].filter(Boolean).join(" / ") || "—"}</dd>
        <dt>Koordinat</dt><dd>{row.latitude}, {row.longitude}</dd>
        {row.koordinat_sumber && <><dt>Koordinat sumber</dt><dd>{row.koordinat_sumber}</dd></>}
        <dt>Luas</dt><dd>{row.luas_ha ? `${row.luas_ha} ha` : "—"}</dd>
        <dt>Kondisi</dt><dd>{row.kondisi || "—"}</dd>
        {row.kode_sumber && <><dt>Potensi di sumber</dt><dd>{row.potensi ? "Terindikasi" : "Tidak ditandai"}</dd></>}
        {row.jenis_kolong && <><dt>Jenis kolong</dt><dd>{row.jenis_kolong}</dd></>}
        {row.estimasi_volume_m3 != null && <><dt>Estimasi volume</dt><dd>{formatNumber(row.estimasi_volume_m3)} m³</dd></>}
        {row.estimasi_volume_efektif_m3 != null && <><dt>Volume efektif estimasi</dt><dd>{formatNumber(row.estimasi_volume_efektif_m3)} m³</dd></>}
        {row.potensi_debit_l_detik != null && <><dt>Debit estimasi</dt><dd>{formatNumber(row.potensi_debit_l_detik)} L/detik</dd></>}
        {row.kapasitas_air_m3_detik != null && <><dt>Kapasitas sumber</dt><dd>{formatNumber(row.kapasitas_air_m3_detik)} m³/detik</dd></>}
        {row.sumber_data && <><dt>Sumber data</dt><dd>{row.sumber_data}</dd></>}
        {row.tahun_data && <><dt>Tahun data</dt><dd>{row.tahun_data}</dd></>}
        {pointOrigin(row) && <><dt>Asal koordinat</dt><dd>{pointOrigin(row)}</dd></>}
        {row.tingkat_verifikasi && <><dt>Tingkat verifikasi</dt><dd>{row.tingkat_verifikasi}</dd></>}
        {row.luas_sumber_m2 != null && <><dt>Luas sumber</dt><dd>{formatNumber(row.luas_sumber_m2)} m²</dd></>}
      </dl>
      {sourceUrl && <a href={sourceUrl} target="_blank" rel="noreferrer">Buka sumber resmi</a>}
      <p>{row.deskripsi || "Belum ada deskripsi."}</p>
    </div>
  );
}

function EmptyState({ title, text }) {
  return <div className="empty-state"><div className="empty-icon">◌</div><div><strong>{title}</strong><p>{text}</p></div></div>;
}

function StatusBadge({ value }) {
  const normalized = String(value || "").toLowerCase();
  const cls = normalized.includes("tinggi") || normalized.includes("menunggu") || normalized.includes("buruk")
    ? "danger"
    : normalized.includes("sedang") || normalized.includes("proses") || normalized.includes("kajian")
      ? "warning"
      : normalized.includes("belum dinilai") || normalized.includes("tidak diketahui") ? "neutral" : "success";
  return <span className={`status-badge ${cls}`}>{value || "—"}</span>;
}

function ResourcePage({ resource, rows, kolong = [], initialFilters = {}, onSave, onDelete, onStatusChange }) {
  const config = resourceConfig[resource];
  const [query, setQuery] = useState(initialFilters.search || "");
  const [filter, setFilter] = useState(resource === "potensi"
    ? initialFilters.jenis || ""
    : initialFilters.status || initialFilters.kondisi || "");
  const [regionFilter, setRegionFilter] = useState(initialFilters.kabupaten || "");
  const [subdistrictFilter, setSubdistrictFilter] = useState(initialFilters.kecamatan || "");
  const [riskFilter, setRiskFilter] = useState(initialFilters.risiko || "");
  const [potentialStatusFilter, setPotentialStatusFilter] = useState(resource === "potensi" ? initialFilters.status || "" : "");
  const [modal, setModal] = useState(null);
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 50;
  const filterKey = resource === "kolong" ? "kabupaten" : resource === "laporan" ? "status" : resource === "potensi" ? "jenis" : "kondisi";
  const filterOptions = [...new Set(rows.map((row) => row[filterKey]).filter(Boolean))].sort();
  const subdistrictOptions = [...new Set(rows
    .filter((row) => !regionFilter || row.kabupaten === regionFilter)
    .map((row) => row.kecamatan)
    .filter(Boolean))].sort();
  const regionOptions = [...new Set(rows.map((row) => row.kabupaten).filter(Boolean))].sort();
  const potentialStatuses = [...new Set(rows.map((row) => row.status).filter(Boolean))].sort();
  const filtered = rows.filter((row) => {
    const text = Object.values(row).filter((value) => value != null).join(" ").toLowerCase();
    if (!text.includes(query.toLowerCase())) return false;
    if (resource === "kolong") {
      const rowRisk = row.risiko || "Belum dinilai";
      return (!regionFilter || row.kabupaten === regionFilter)
        && (!subdistrictFilter || row.kecamatan === subdistrictFilter)
        && (!riskFilter || rowRisk === riskFilter);
    }
    if (resource === "potensi") {
      return (!filter || row.jenis === filter)
        && (!potentialStatusFilter || row.status === potentialStatusFilter);
    }
    return !filter || row[filterKey] === filter;
  });
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageRows = filtered.slice((page - 1) * pageSize, page * pageSize);
  const handleSave = async (formData) => {
    setSaving(true);
    setError("");
    try {
      await onSave(resource, formData, modal?.row?.id);
      setModal(null);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };
  const handleDelete = async (row) => {
    if (!window.confirm(`Hapus ${config.singular} "${row.nama || row.judul || row.nama_jalan}"? Tindakan ini tidak dapat dibatalkan.`)) return;
    try {
      await onDelete(resource, row.id);
      if (selected?.id === row.id) setSelected(null);
    } catch (requestError) {
      setError(requestError.message);
    }
  };
  return (
    <section className="panel resource-panel">
      <PanelTitle
        title={config.title}
        description={config.description}
        action={<button className="primary-button" onClick={() => { setError(""); setModal({ row: null }); }}>＋ {resource === "jalur" ? "Tambah Jalur Akses" : "Tambah data"}</button>}
      />
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="filter-bar resource-filters">
        <input aria-label={`Cari ${config.singular}`} placeholder={`Cari ${config.singular}...`} value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} />
        {resource === "kolong" ? (
          <>
            <select aria-label="Filter kabupaten" value={regionFilter} onChange={(event) => { setRegionFilter(event.target.value); setSubdistrictFilter(""); setPage(1); }}><option value="">Semua kabupaten</option>{regionOptions.map((option) => <option key={option}>{option}</option>)}</select>
            <select aria-label="Filter kecamatan" value={subdistrictFilter} onChange={(event) => { setSubdistrictFilter(event.target.value); setPage(1); }}><option value="">Semua kecamatan</option>{subdistrictOptions.map((option) => <option key={option}>{option}</option>)}</select>
            <select aria-label="Filter risiko" value={riskFilter} onChange={(event) => { setRiskFilter(event.target.value); setPage(1); }}><option value="">Semua risiko</option>{["Rendah", "Sedang", "Tinggi", "Belum dinilai"].map((option) => <option key={option}>{option}</option>)}</select>
          </>
        ) : resource === "potensi" ? (
          <>
            <select aria-label="Filter jenis potensi" value={filter} onChange={(event) => { setFilter(event.target.value); setPage(1); }}><option value="">Semua jenis</option>{filterOptions.map((option) => <option key={option}>{option}</option>)}</select>
            <select aria-label="Filter status potensi" value={potentialStatusFilter} onChange={(event) => { setPotentialStatusFilter(event.target.value); setPage(1); }}><option value="">Semua status</option>{potentialStatuses.map((option) => <option key={option}>{option}</option>)}</select>
          </>
        ) : (
          <select aria-label={`Filter ${config.title}`} value={filter} onChange={(event) => { setFilter(event.target.value); setPage(1); }}><option value="">Semua {filterKey === "jenis" ? "jenis" : filterKey === "kondisi" ? "kondisi" : "status"}</option>{filterOptions.map((option) => <option key={option}>{option}</option>)}</select>
        )}
        <span className="result-count">{filtered.length} data</span>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr>{(resource === "kolong" ? ["Nama kolong", "Kabupaten", "Koordinat", "Luas", "Risiko", "Aksi"] : resource === "laporan" ? ["Laporan", "Lokasi", "Tanggal", "Status", "Kelola status", "Aksi"] : resource === "potensi" ? ["Potensi", "Jenis", "Kolong terkait", "Status", "Aksi"] : ["Jalur akses", "Jenis jalan", "Kondisi", "Kolong tujuan", "Aksi"]).map((label) => <th key={label}>{label}</th>)}</tr></thead>
          <tbody>
            {!filtered.length && <tr><td className="table-empty" colSpan="6"><EmptyState title={rows.length ? "Data tidak ditemukan" : resource === "jalur" ? "Jalur akses belum terdaftar" : "Belum ada data"} text={rows.length ? "Ubah kata pencarian atau filter." : resource === "jalur" ? "Data jalan belum tersedia. Lokasi kolong tetap ditampilkan pada peta." : `Belum ada ${config.singular} di database. Tambahkan data baru untuk memulai.`} /></td></tr>}
            {pageRows.map((row) => <tr key={row.id}>
              {resource === "kolong" && <><td><button className="table-primary" onClick={() => setSelected(row)}>{row.nama}</button><small>{row.kecamatan || "Kecamatan belum diisi"}</small></td><td>{row.kabupaten || "—"}</td><td>{row.latitude}, {row.longitude}</td><td>{row.luas_ha ? `${row.luas_ha} ha` : "—"}</td><td><StatusBadge value={row.risiko} /></td></>}
              {resource === "laporan" && <><td><button className="table-primary" onClick={() => setSelected(row)}>{row.judul}</button><small>{row.nama_pelapor || "Pelapor anonim"}</small></td><td>{row.lokasi_kejadian}</td><td>{formatDate(row.tanggal_laporan)}</td><td><StatusBadge value={row.status} /></td><td><select className="inline-select" aria-label={`Status ${row.judul}`} value={row.status} onChange={(event) => onStatusChange(row, event.target.value)}>{["Menunggu", "Diproses", "Selesai"].map((status) => <option key={status}>{status}</option>)}</select></td></>}
              {resource === "potensi" && <><td><button className="table-primary" onClick={() => setSelected(row)}>{row.nama}</button></td><td>{row.jenis}</td><td>{row.kolong_nama || "Belum ditautkan"}</td><td><StatusBadge value={row.status} /></td></>}
              {resource === "jalur" && <><td><button className="table-primary" onClick={() => setSelected(row)}>{row.nama_jalan}</button><small>{row.osm_way_id ? `OpenStreetMap way ${row.osm_way_id}` : row.keterangan || "Tanpa keterangan"}</small></td><td>{row.jenis_jalan || "—"}</td><td>{row.kondisi || (row.osm_way_id ? "Belum diverifikasi" : "—")}</td><td>{row.kolong_nama || "Belum ditautkan"}</td></>}
              <td><div className="row-actions"><button title="Lihat detail" aria-label="Lihat detail" onClick={() => setSelected(row)}>◉</button>{!(resource === "jalur" && row.osm_way_id) && <><button title="Edit" aria-label="Edit" onClick={() => { setError(""); setModal({ row }); }}>✎</button><button title="Hapus" aria-label="Hapus" className="delete-action" onClick={() => handleDelete(row)}>×</button></>}</div></td>
            </tr>)}
          </tbody>
        </table>
      </div>
      {filtered.length > pageSize && <div className="pagination-controls"><button className="soft-button" disabled={page === 1} onClick={() => setPage(page - 1)}>‹ Sebelumnya</button><span>Halaman {page} dari {pageCount} · {filtered.length} data</span><button className="soft-button" disabled={page === pageCount} onClick={() => setPage(page + 1)}>Berikutnya ›</button></div>}
      {modal && <ResourceModal config={config} row={modal.row} resource={resource} kolong={kolong} onClose={() => setModal(null)} onSave={handleSave} saving={saving} error={error} />}
      {selected && <DetailModal title={config.title} row={selected} onClose={() => setSelected(null)} />}
    </section>
  );
}

function KolongPicker({ items, value, onChange, required }) {
  const selected = items.find((item) => String(item.id) === String(value));
  const [query, setQuery] = useState(selected?.nama || "");
  const [open, setOpen] = useState(false);
  const firstOptionRef = useRef(null);
  const options = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("id-ID");
    const matches = normalizedQuery
      ? items.filter((item) => `${item.nama || ""} ${item.kabupaten || ""} ${item.kecamatan || ""}`.toLocaleLowerCase("id-ID").includes(normalizedQuery))
      : items;
    return matches.slice(0, 25);
  }, [items, query]);

  const close = () => {
    setOpen(false);
    setQuery(selected?.nama || "");
  };

  const choose = (item) => {
    onChange(String(item.id));
    setQuery(item.nama);
    setOpen(false);
  };

  return (
    <div className="kolong-picker" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) close();
    }} onKeyDown={(event) => {
      if (event.key === "Escape") close();
    }}>
      <input
        type="search"
        role="combobox"
        aria-label={required ? "Cari kolong tujuan (wajib)" : "Cari kolong terkait"}
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? "kolong-picker-options" : undefined}
        aria-required={required}
        placeholder="Cari nama, kecamatan, atau kabupaten..."
        value={query}
        onFocus={() => setOpen(true)}
        onChange={(event) => {
          setQuery(event.target.value);
          onChange("");
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") close();
          if (event.key === "ArrowDown" && open) firstOptionRef.current?.focus();
          if (event.key === "Enter" && open && options.length === 1) {
            event.preventDefault();
            choose(options[0]);
          }
        }}
      />
      {value && <button type="button" className="kolong-picker-clear" onClick={() => { onChange(""); setQuery(""); }}>Hapus pilihan</button>}
      {open && (
        <div className="kolong-picker-options" id="kolong-picker-options" role="listbox" aria-label="Hasil pencarian kolong">
          {options.length ? options.map((item, index) => (
            <button
              type="button"
              role="option"
              aria-selected={String(item.id) === String(value)}
              className="kolong-picker-option"
              key={item.id}
              ref={index === 0 ? firstOptionRef : undefined}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(item)}
            >
              <strong>{item.nama}</strong><small>{[item.kecamatan, item.kabupaten].filter(Boolean).join(" · ") || "Wilayah belum diisi"}</small>
            </button>
          )) : <p className="kolong-picker-empty">Tidak ada kolong yang cocok.</p>}
          {options.length === 25 && <small className="kolong-picker-limit">Menampilkan maksimal 25 hasil; lanjutkan mengetik untuk mempersempit.</small>}
        </div>
      )}
    </div>
  );
}

function ResourceModal({ config, row, resource, kolong, onClose, onSave, saving, error }) {
  const [values, setValues] = useState(() => {
    const defaults = resource === "laporan" ? { tanggal_laporan: new Date().toISOString().slice(0, 10), status: "Menunggu" } : resource === "kolong" ? { kondisi: "Perlu pemantauan", risiko: "Belum dinilai" } : resource === "potensi" ? { status: "Kajian awal" } : {};
    return { ...defaults, ...row };
  });
  const [routePoints, setRoutePoints] = useState(() => (row?.points || [])
    .slice()
    .sort((left, right) => Number(left.urutan) - Number(right.urutan))
    .map(({ latitude, longitude }) => ({ latitude: Number(latitude), longitude: Number(longitude) })));
  const [validation, setValidation] = useState("");
  const submit = (event) => {
    event.preventDefault();
    for (const [key, label, type, required] of config.fields) {
      if (required && !String(values[key] ?? "").trim()) {
        setValidation(`${label} wajib diisi.`);
        return;
      }
      if (resource === "kolong" && ["latitude", "longitude"].includes(key)) {
        const number = Number(values[key]);
        if (!Number.isFinite(number) || (key === "latitude" && (number < -90 || number > 90)) || (key === "longitude" && (number < -180 || number > 180))) {
          setValidation(`${label} harus berupa koordinat yang valid.`);
          return;
        }
      }
      if (type === "url" && values[key] && !/^https?:\/\//i.test(values[key])) {
        setValidation(`${label} harus berupa URL yang diawali http:// atau https://.`);
        return;
      }
    }
    if (resource === "jalur" && routePoints.length < 2) {
      setValidation("Gambar jalur dengan memilih minimal dua titik pada peta.");
      return;
    }
    const numericKeys = ["latitude", "longitude", "luas_ha", "kedalaman_m", "kolong_id"];
    const payload = Object.fromEntries(Object.entries(values).filter(([key]) => config.fields.some(([field]) => field === key)).map(([key, value]) => [key, value === "" ? null : numericKeys.includes(key) && value !== null ? Number(value) : value]));
    if (resource === "jalur") {
      payload.points = routePoints.map(({ latitude, longitude }) => ({ latitude, longitude }));
    }
    setValidation("");
    onSave(payload);
  };
  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form className="modal-card form-modal" onSubmit={submit}>
        <div className="modal-heading">
          <div>
            <h2>{row ? "Edit" : "Tambah"} {config.singular}</h2>
            <p>Isi informasi yang tersedia. Kolom bertanda wajib harus diisi.</p>
          </div>
          <button type="button" className="modal-close" onClick={onClose}>×</button>
        </div>
        <div className="form-grid">
          {config.fields.map(([key, label, type, required, options]) => (
            <label className={type === "textarea" || type === "checkbox" ? "field-wide" : ""} key={key}>
              {label}{required && <span className="required"> *</span>}
              {type === "select" ? (
                <select required={required} value={values[key] ?? ""} onChange={(event) => setValues({ ...values, [key]: event.target.value })}>
                  <option value="">Pilih...</option>
                  {options.map((option) => <option key={option}>{option}</option>)}
                </select>
              ) : type === "kolong" ? (
                <KolongPicker items={kolong} value={values.kolong_id} required={required} onChange={(kolongId) => setValues({ ...values, kolong_id: kolongId })} />
              ) : type === "textarea" ? (
                <textarea required={required} rows="3" value={values[key] ?? ""} onChange={(event) => setValues({ ...values, [key]: event.target.value })} />
              ) : type === "checkbox" ? (
                <input type="checkbox" checked={Boolean(Number(values[key]))} onChange={(event) => setValues({ ...values, [key]: event.target.checked })} />
              ) : (
                <input required={required} type={type} step={type === "number" ? "any" : undefined} value={values[key] ?? ""} onChange={(event) => setValues({ ...values, [key]: event.target.value })} />
              )}
            </label>
          ))}
        </div>
        {resource === "jalur" && (
          <section className="route-drawing-field">
            <div className="route-drawing-heading">
              <div>
                <strong>Gambar jalur jalan</strong>
                <p>Klik peta untuk menambahkan titik secara berurutan. Minimal 2 titik, maksimal 2000.</p>
              </div>
              <div className="route-point-actions">
                <button type="button" className="soft-button" disabled={!routePoints.length} onClick={() => setRoutePoints((points) => points.slice(0, -1))}>Urungkan titik</button>
                <button type="button" className="soft-button" disabled={!routePoints.length} onClick={() => setRoutePoints([])}>Hapus titik</button>
              </div>
            </div>
            <AccessMap
              kolong={kolong}
              selectedKolongId={values.kolong_id}
              draftPoints={routePoints}
              onDraftPointsChange={setRoutePoints}
              height="320px"
            />
            <p className="route-point-count" aria-live="polite">{routePoints.length} titik jalur dipilih</p>
          </section>
        )}
        {(validation || error) && <div className="form-error" role="alert">{validation || error}</div>}
        <div className="modal-actions">
          <button type="button" className="soft-button" onClick={onClose}>Batal</button>
          <button className="primary-button" disabled={saving}>{saving ? "Menyimpan..." : "Simpan data"}</button>
        </div>
      </form>
    </div>
  );
}

function DetailModal({ title, row, onClose }) {
  const displayName = row.nama || row.judul || row.nama_jalan || "Detail";
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><div className="modal-card detail-modal"><div className="modal-heading"><div><h2>{displayName}</h2><p>{title}</p></div><button className="modal-close" onClick={onClose}>×</button></div>{row.foto_url && <img className="detail-photo" src={row.foto_url} alt={`Foto ${displayName}`} />}  <dl>{Object.entries(row).filter(([key, value]) => value != null && !["id", "created_at", "updated_at", "foto_url"].includes(key)).map(([key, value]) => <Fragment key={key}><dt>{key.replaceAll("_", " ")}</dt><dd>{Array.isArray(value) ? `${value.length} titik jalur` : key === "tanggal_laporan" ? formatDate(value) : String(value)}</dd></Fragment>)}</dl>{row.foto_url && <a href={row.foto_url} target="_blank" rel="noreferrer">Buka foto pendukung</a>}<button className="primary-button detail-done" onClick={onClose}>Tutup</button></div></div>;
}

function Statistics({ dashboard, reports, potentials, onNavigate }) {
  const regions = dashboard?.regions || [];
  const references = dashboard?.statistical_references || [];
  const risks = dashboard?.risk || { Rendah: 0, Sedang: 0, Tinggi: 0, "Belum dinilai": 0 };
  const riskCategories = [["Rendah", "low-dot"], ["Sedang", "medium-dot"], ["Tinggi", "high-dot"], ["Belum dinilai", "unknown-dot"]];
  const maxRegion = Math.max(1, ...regions.map((region) => Number(region.total)));
  const totalRisk = Object.values(risks).reduce((total, value) => total + Number(value || 0), 0);
  const reportStatuses = ["Menunggu", "Diproses", "Selesai"].map((status) => ({ status, total: reports.filter((report) => report.status === status).length }));
  const potentialTypes = [...new Set(potentials.map((row) => row.jenis).filter(Boolean))].map((jenis) => ({ jenis, total: potentials.filter((row) => row.jenis === jenis).length }));
  return <div className="statistics-grid">
    <section className="panel chart-panel"><PanelTitle title="Kolong per kabupaten" description="Pilih wilayah untuk membuka data kolong" />{regions.length ? <div className="bar-chart">{regions.map((region) => <button type="button" className="bar-row chart-action" key={region.kabupaten} onClick={() => onNavigate("Data Kolong", { kabupaten: region.kabupaten })} aria-label={`Tampilkan ${region.total} kolong di ${region.kabupaten}`}><span>{region.kabupaten}</span><span className="bar-track"><i style={{ width: `${Number(region.total) / maxRegion * 100}%` }} /></span><strong>{region.total}</strong></button>)}</div> : <EmptyState title="Belum ada data wilayah" text="Data grafik muncul setelah lokasi kolong ditambahkan." />}</section>
    <section className="panel chart-panel"><PanelTitle title="Distribusi tingkat risiko" description="Pilih kategori untuk melihat kolong" />{totalRisk ? <div className="risk-stats">{riskCategories.map(([label, dot]) => <button type="button" className="risk-stat-action" key={label} onClick={() => onNavigate("Data Kolong", { risiko: label })} aria-label={`Tampilkan kolong berisiko ${label}`}><span className={`risk-dot ${dot}`} /><span>{label}</span><span className="bar-track"><i className={dot} style={{ width: `${Number(risks[label] || 0) / totalRisk * 100}%` }} /></span><strong>{risks[label] || 0}</strong></button>)}</div> : <EmptyState title="Belum ada klasifikasi risiko" text="Data risiko akan tampil saat tersedia." />}</section>
    <section className="panel chart-panel"><PanelTitle title="Laporan keselamatan" description="Pilih status untuk melihat laporan" /><div className="mini-metrics">{reportStatuses.map((item) => <button type="button" className="mini-metric-action" key={item.status} onClick={() => onNavigate("Laporan Keselamatan", { status: item.status })}><span>{item.status}</span><strong>{item.total}</strong></button>)}</div><p className="chart-footnote">Total laporan tersimpan: {reports.length}</p></section>
    <section className="panel chart-panel"><PanelTitle title="Potensi pemanfaatan" description="Pilih kategori untuk melihat data" /><div className="mini-metrics"><div><span>Kolong terindikasi sumber resmi</span><strong>{dashboard?.summary?.kolong_berpotensi ?? 0}</strong></div><div><span>Rencana pemanfaatan tercatat</span><strong>{dashboard?.summary?.potensi ?? 0}</strong></div></div>{potentialTypes.length ? <div className="bar-chart">{potentialTypes.map((item) => <button type="button" className="bar-row chart-action" key={item.jenis} onClick={() => onNavigate("Potensi Pemanfaatan", { jenis: item.jenis })} aria-label={`Tampilkan ${item.total} potensi jenis ${item.jenis}`}><span>{item.jenis}</span><span className="bar-track"><i style={{ width: `${item.total / Math.max(...potentialTypes.map((entry) => entry.total)) * 100}%` }} /></span><strong>{item.total}</strong></button>)}</div> : <EmptyState title="Belum ada rencana pemanfaatan" text="Kategori rencana akan tampil setelah dikelola pada menu Potensi Pemanfaatan." />}</section>
    <section className="panel chart-panel reference-chart">
      <PanelTitle title="Referensi statistik nonspasial" description="Angka dalam dokumen sumber; tidak ditampilkan sebagai marker." />
      {references.length ? (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Wilayah</th><th>Indikator</th><th>Jumlah</th><th>Tahun</th><th>Verifikasi / catatan</th></tr></thead>
            <tbody>{references.map((item) => <tr key={item.kabupaten}>
              <td>{item.kabupaten}</td>
              <td>{item.indikator}</td>
              <td>{item.jumlah}</td>
              <td>{item.tahun_data}</td>
              <td>{item.tingkat_verifikasi}. {item.catatan}</td>
            </tr>)}</tbody>
          </table>
        </div>
      ) : <EmptyState title="Belum ada referensi statistik" text="Referensi statistik nonspasial akan ditampilkan setelah tersedia di database." />}
    </section>
  </div>;
}

export default App;
