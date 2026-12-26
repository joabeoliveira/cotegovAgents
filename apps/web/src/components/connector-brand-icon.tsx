"use client";

interface ConnectorBrandIconProps {
  id: string;
  size?: number;
}

export function ConnectorBrandIcon({
  id,
  size = 38,
}: ConnectorBrandIconProps) {
  const iconSize = Math.round(size * 0.62);
  const radius = size >= 42 ? 11 : 9;

  const wrapStyle = (bg: string, border = "rgba(255,255,255,0.08)") => ({
    width: size,
    height: size,
    borderRadius: radius,
    background: bg,
    border: `1px solid ${border}`,
    display: "grid",
    placeItems: "center",
    flexShrink: 0,
  });

  switch (id) {
    /* ===== ECOSSISTEMA COTEGOV ===== */
    case "conn-cotegov":
      return (
        <span aria-hidden="true" style={wrapStyle("linear-gradient(145deg,#3ba17f,#215d49)")}>
          <svg fill="none" height={iconSize} viewBox="0 0 24 24" width={iconSize}>
            <path
              d="M12 2.5 4.5 5.8v5.8c0 4.8 3.2 9 7.5 10.2 4.3-1.2 7.5-5.4 7.5-10.2V5.8L12 2.5Z"
              stroke="#ffffff"
              strokeLinejoin="round"
              strokeWidth="2"
            />
            <circle cx="12" cy="11.5" fill="#ffffff" r="2.6" />
          </svg>
        </span>
      );

    case "conn-repactuagov":
      return (
        <span aria-hidden="true" style={wrapStyle("linear-gradient(145deg,#6366f1,#4338ca)")}>
          <svg fill="none" height={iconSize} viewBox="0 0 24 24" width={iconSize}>
            <path
              d="M4 17 9 12l4 3 7-8"
              stroke="#ffffff"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2.1"
            />
            <path
              d="M16 7h4v4"
              stroke="#ffffff"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2.1"
            />
            <path d="M4 20h16" stroke="rgba(255,255,255,0.65)" strokeLinecap="round" strokeWidth="1.8" />
          </svg>
        </span>
      );

    /* ===== GOOGLE WORKSPACE ===== */
    case "conn-gmail":
      return (
        <span aria-hidden="true" style={wrapStyle("#ffffff")}>
          <svg fill="none" height={iconSize} viewBox="0 0 24 24" width={iconSize}>
            <path d="M3 7.5v10a1.5 1.5 0 0 0 1.5 1.5H7V11l-4-3.5Z" fill="#4285F4" />
            <path d="M21 7.5v10a1.5 1.5 0 0 1-1.5 1.5H17V11l4-3.5Z" fill="#34A853" />
            <path d="M17 11V6.2L12 10 7 6.2V11l5 3.8L17 11Z" fill="#EA4335" />
            <path d="M3 7.5A1.8 1.8 0 0 1 5.9 6.1L7 7v4L3 7.5Z" fill="#C5221F" />
            <path d="M21 7.5a1.8 1.8 0 0 0-2.9-1.4L17 7v4l4-3.5Z" fill="#FBBC04" />
          </svg>
        </span>
      );

    case "conn-google-sheets":
      return (
        <span aria-hidden="true" style={wrapStyle("#ffffff")}>
          <svg fill="none" height={iconSize} viewBox="0 0 24 24" width={iconSize}>
            <path d="M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z" fill="#0F9D58" />
            <path d="M14 2v5h5" fill="#87CEAC" />
            <rect height="7" rx="0.8" stroke="#ffffff" strokeWidth="1.5" width="9" x="7.5" y="11" />
            <path d="M7.5 14.5h9M12 11v7" stroke="#ffffff" strokeWidth="1.4" />
          </svg>
        </span>
      );

    case "conn-google-docs":
      return (
        <span aria-hidden="true" style={wrapStyle("#ffffff")}>
          <svg fill="none" height={iconSize} viewBox="0 0 24 24" width={iconSize}>
            <path d="M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z" fill="#4285F4" />
            <path d="M14 2v5h5" fill="#A1C2FA" />
            <path
              d="M8 12h8M8 15h8M8 18h5"
              stroke="#ffffff"
              strokeLinecap="round"
              strokeWidth="1.6"
            />
          </svg>
        </span>
      );

    case "conn-google-drive":
      return (
        <span aria-hidden="true" style={wrapStyle("#ffffff")}>
          <svg fill="none" height={iconSize} viewBox="0 0 24 24" width={iconSize}>
            <path d="M8.5 3.5h7l6 10.5h-7L8.5 3.5Z" fill="#FBBC04" />
            <path d="M2.5 14 8.5 3.5l3.5 6-6 10.5L2.5 14Z" fill="#0F9D58" />
            <path d="M6 20h12l3.5-6h-12L6 20Z" fill="#4285F4" />
          </svg>
        </span>
      );

    case "conn-google-calendar":
      return (
        <span aria-hidden="true" style={wrapStyle("#ffffff")}>
          <svg fill="none" height={iconSize} viewBox="0 0 24 24" width={iconSize}>
            <rect fill="#4285F4" height="17" rx="3" width="18" x="3" y="4" />
            <rect fill="#ffffff" height="10" rx="1" width="12" x="6" y="8" />
            <path d="M15 21h3a3 3 0 0 0 3-3v-3h-6v6Z" fill="#EA4335" />
            <path d="M15 15h6v-3h-6v3Z" fill="#FBBC04" />
            <path d="M12 18h3v3h-3v-3Z" fill="#34A853" />
            <text
              fill="#1e40af"
              fontFamily="system-ui, sans-serif"
              fontSize="7.5"
              fontWeight="800"
              textAnchor="middle"
              x="12"
              y="15.5"
            >
              31
            </text>
          </svg>
        </span>
      );

    /* ===== MENSAGERIA ===== */
    case "conn-telegram":
      return (
        <span aria-hidden="true" style={wrapStyle("#229ED9")}>
          <svg fill="none" height={iconSize} viewBox="0 0 24 24" width={iconSize}>
            <path
              d="M20.6 4.4 3.4 11.1c-.9.35-.88 1.63.04 1.94l4.3 1.44 1.65 5.1c.25.78 1.24.97 1.76.34l2.48-2.96 4.42 3.24c.68.5 1.65.13 1.83-.7l2.58-13.7c.18-.94-.76-1.7-1.86-1.4Z"
              fill="#ffffff"
            />
            <path d="m9.5 14.6 8.3-6.4-6.4 7.8-.4 2.8-1.5-4.2Z" fill="#B8E1F5" />
          </svg>
        </span>
      );

    case "conn-whatsapp":
      return (
        <span aria-hidden="true" style={wrapStyle("#25D366")}>
          <svg fill="none" height={iconSize} viewBox="0 0 24 24" width={iconSize}>
            <path
              d="M12 3a9 9 0 0 0-7.7 13.6L3 21l4.6-1.2A9 9 0 1 0 12 3Z"
              stroke="#ffffff"
              strokeLinejoin="round"
              strokeWidth="2"
            />
            <path
              d="M9.4 8.8c-.2-.5-.5-.5-.8-.5h-.6c-.3 0-.7.2-.9.6-.3.4-1 1-1 2.4s1 2.7 1.2 2.9c.1.2 2 3.1 4.9 4.2 2.4.9 2.9.7 3.4.7.5-.1 1.7-.7 1.9-1.4.2-.7.2-1.2.2-1.4-.1-.1-.3-.2-.7-.4l-1.7-.8c-.3-.1-.5-.2-.7.2l-.7.9c-.2.2-.4.2-.8.1-.4-.2-1.5-.6-2.9-1.8-1.1-1-1.8-2.1-2-2.5-.2-.4 0-.6.1-.8l.5-.6c.2-.2.2-.4.3-.6 0-.2 0-.4-.1-.6l-.7-1.6Z"
              fill="#ffffff"
            />
          </svg>
        </span>
      );

    case "conn-slack":
      return (
        <span aria-hidden="true" style={wrapStyle("#ffffff")}>
          <svg fill="none" height={iconSize} viewBox="0 0 24 24" width={iconSize}>
            <path d="M6 15a2 2 0 1 1-2-2h2v2Zm1 0a2 2 0 1 1 4 0v5a2 2 0 1 1-4 0v-5Z" fill="#E01E5A" />
            <path d="M9 6a2 2 0 1 1 2-2v2H9Zm0 1a2 2 0 1 1 0 4H4a2 2 0 1 1 0-4h5Z" fill="#36C5F0" />
            <path d="M18 9a2 2 0 1 1 2 2h-2V9Zm-1 0a2 2 0 1 1-4 0V4a2 2 0 1 1 4 0v5Z" fill="#2EB67D" />
            <path d="M15 18a2 2 0 1 1-2 2v-2h2Zm0-1a2 2 0 1 1 0-4h5a2 2 0 1 1 0 4h-5Z" fill="#ECB22E" />
          </svg>
        </span>
      );

    case "conn-github":
      return (
        <span aria-hidden="true" style={wrapStyle("#24292f")}>
          <svg fill="none" height={iconSize} viewBox="0 0 24 24" width={iconSize}>
            <path
              d="M8.2 20.7c-3.8-1.3-6.4-4.8-6.4-9A10.2 10.2 0 0 1 12 1.5a10.2 10.2 0 0 1 10.2 10.2c0 4.2-2.6 7.7-6.4 9-.5.1-.7-.2-.7-.5v-2.4c0-1.7-.6-2.8-1.3-3.3 3.1-.3 5.1-1.5 5.1-4.3 0-1.2-.5-2.2-1.3-3 .1-.5.4-1.6-.2-2.8-1.1 0-2.1.7-2.7 1.1a10 10 0 0 0-5.4 0C8.7 5 7.7 4.4 6.6 4.4 6 5.6 6.3 6.7 6.4 7.2c-.8.8-1.3 1.8-1.3 3 0 2.8 2 4 5.1 4.3-.7.5-1.1 1.1-1.3 2-.7.4-2.4.8-3.3-1-.4-.7-1.1-1-1.8-.9 1.2.7 1.4 1.5 1.9 2.1.8.9 1.9.8 3.1.4v3.1c0 .3-.2.6-.6.5Z"
              fill="#ffffff"
            />
          </svg>
        </span>
      );

    /* ===== MICROSOFT 365 ===== */
    case "conn-ms-teams":
      return (
        <span aria-hidden="true" style={wrapStyle("#505AC9")}>
          <svg fill="none" height={iconSize} viewBox="0 0 24 24" width={iconSize}>
            <circle cx="17.5" cy="7.5" fill="#A6B1FF" r="2.2" />
            <path d="M14.5 11.5h5a1.5 1.5 0 0 1 1.5 1.5v3.5a3 3 0 0 1-3 3h-1" fill="#7B83EB" />
            <rect fill="#ffffff" height="11" rx="2" width="11" x="3" y="7" />
            <path d="M6 10h5M8.5 10v5.5" stroke="#505AC9" strokeLinecap="round" strokeWidth="2" />
          </svg>
        </span>
      );

    case "conn-onedrive":
      return (
        <span aria-hidden="true" style={wrapStyle("#ffffff")}>
          <svg fill="none" height={iconSize} viewBox="0 0 24 24" width={iconSize}>
            <path
              d="M7.5 18h10a3.5 3.5 0 0 0 .8-6.9A5.2 5.2 0 0 0 8.2 9.4 4.3 4.3 0 0 0 7.5 18Z"
              fill="#0078D4"
            />
            <path
              d="M7.5 18h6.2l3.8-4.5a5 5 0 0 0-9.3-4.1A4.3 4.3 0 0 0 7.5 18Z"
              fill="#28A8EA"
            />
          </svg>
        </span>
      );

    /* ===== PORTAIS PÚBLICOS ===== */
    case "conn-pncp":
    case "conn-comprasgov":
      return (
        <span
          aria-hidden="true"
          style={wrapStyle(id === "conn-pncp" ? "#1351B4" : "#071D41")}
        >
          <svg fill="none" height={iconSize} viewBox="0 0 24 24" width={iconSize}>
            <path
              d="M3 9.5 12 4l9 5.5H3ZM5 11v7M9.5 11v7M14.5 11v7M19 11v7M3 19.5h18"
              stroke="#ffffff"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.8"
            />
          </svg>
        </span>
      );

    case "conn-diario":
      return (
        <span aria-hidden="true" style={wrapStyle("#0f766e")}>
          <svg fill="none" height={iconSize} viewBox="0 0 24 24" width={iconSize}>
            <path
              d="M5 4h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z"
              stroke="#ffffff"
              strokeWidth="1.8"
            />
            <path
              d="M18 8h2v10a2 2 0 0 1-2 2M8 9h6M8 13h6M8 16.5h4"
              stroke="#ffffff"
              strokeLinecap="round"
              strokeWidth="1.7"
            />
          </svg>
        </span>
      );

    /* ===== PRODUTIVIDADE E DADOS ===== */
    case "conn-notion":
      return (
        <span aria-hidden="true" style={wrapStyle("#ffffff")}>
          <svg fill="none" height={iconSize} viewBox="0 0 24 24" width={iconSize}>
            <rect height="17" rx="2.5" stroke="#111827" strokeWidth="1.9" width="16" x="4" y="3.5" />
            <path
              d="M8.5 16V8.5l7 7.5V8.5"
              stroke="#111827"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
            />
          </svg>
        </span>
      );

    case "conn-airtable":
      return (
        <span aria-hidden="true" style={wrapStyle("#ffffff")}>
          <svg fill="none" height={iconSize} viewBox="0 0 24 24" width={iconSize}>
            <path d="M12 4 3.5 7.5 12 11l8.5-3.5L12 4Z" fill="#FCB400" />
            <path d="M12.8 12.2v7.3l7.7-3.4V8.8l-7.7 3.4Z" fill="#18BFFF" />
            <path d="M11.2 12.2 3.5 8.8v7.3l7.7 3.4v-7.3Z" fill="#F82B60" />
          </svg>
        </span>
      );

    case "conn-tavily":
      return (
        <span aria-hidden="true" style={wrapStyle("#0f172a")}>
          <svg fill="none" height={iconSize} viewBox="0 0 24 24" width={iconSize}>
            <circle cx="11" cy="11" r="6.2" stroke="#38bdf8" strokeWidth="2.1" />
            <path d="m16 16 4.2 4.2" stroke="#38bdf8" strokeLinecap="round" strokeWidth="2.2" />
            <path d="M11 8v6M8 11h6" stroke="#facc15" strokeLinecap="round" strokeWidth="1.7" />
          </svg>
        </span>
      );

    case "conn-firecrawl":
      return (
        <span aria-hidden="true" style={wrapStyle("#fff7ed")}>
          <svg fill="none" height={iconSize} viewBox="0 0 24 24" width={iconSize}>
            <path
              d="M12.5 3c.3 3.4-2.8 4.8-2.8 7.8 0 1.4.9 2.3 2.1 2.3 1.5 0 2.4-1.3 2.3-3.1 2.5 1.5 4.4 4.1 4.4 7a6.5 6.5 0 1 1-13 0c0-3.5 2.4-6.3 4.5-8.5.9-1 2.2-2.6 2.5-5.5Z"
              fill="#f97316"
            />
          </svg>
        </span>
      );

    case "http_api":
      return (
        <span aria-hidden="true" style={wrapStyle("#ea580c")}>
          <svg fill="none" height={iconSize} viewBox="0 0 24 24" width={iconSize}>
            <circle cx="12" cy="12" r="8.5" stroke="#ffffff" strokeWidth="1.8" />
            <path d="M3.5 12h17M12 3.5a12 12 0 0 1 0 17M12 3.5a12 12 0 0 0 0 17" stroke="#ffffff" strokeWidth="1.5" />
          </svg>
        </span>
      );

    case "mcp_server":
      return (
        <span aria-hidden="true" style={wrapStyle("#7c3aed")}>
          <svg fill="none" height={iconSize} viewBox="0 0 24 24" width={iconSize}>
            <path
              d="M9 7V4M15 7V4M7 7h10v4a5 5 0 0 1-10 0V7ZM12 16v4"
              stroke="#ffffff"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.9"
            />
          </svg>
        </span>
      );

    default:
      return (
        <span aria-hidden="true" style={wrapStyle("#2563eb")}>
          <svg fill="none" height={iconSize} viewBox="0 0 24 24" width={iconSize}>
            <circle cx="12" cy="12" r="7" stroke="#ffffff" strokeWidth="2" />
          </svg>
        </span>
      );
  }
}
