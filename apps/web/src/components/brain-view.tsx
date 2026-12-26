"use client";

import { ChangeEvent, DragEvent, FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { BOTS, BotId } from "@/lib/bots-data";
import {
  DriveItem,
  INITIAL_DRIVE_ITEMS,
  INITIAL_FOLDERS,
  INITIAL_MEMORY_REVISIONS,
  INITIAL_WIKI_PAGES,
  PersonalMemoryRevision,
  SourceClassification,
  WikiFolder,
  WikiPage,
} from "@/lib/brain-data";
import styles from "./brain-view.module.css";

type BrainSection = "sobre" | "base" | "drive";
type WikiMode = "overview" | "folder" | "page" | "graph" | "trash" | "semantic";

interface SemanticMatch {
  pageId?: string;
  code: string;
  title: string;
  section: string;
  origin: string;
  score: number;
  excerpt: string;
}

interface WikiPageVersion {
  id: string;
  versionNumber: number;
  title: string;
  content: string;
  author: string;
  createdAt: string;
}

function formatVersionTimestamp(raw: string): string {
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

function buildVersionSnippet(content: string): string {
  const normalized = content.replace(/\s+/g, " ").trim();
  if (!normalized) return "Sem conteúdo textual registrado.";
  return normalized.length > 180 ? `${normalized.slice(0, 180)}…` : normalized;
}

interface BrainViewProps {
  sidebarCollapsed: boolean;
  onToggleSidebar: (collapsed: boolean) => void;
  onOpenBotChat: (botId: BotId) => void;
}

const BOT_NAME_MAP: Record<BotId, string> = BOTS.reduce(
  (acc, bot) => {
    acc[bot.id] = bot.name;
    return acc;
  },
  {} as Record<BotId, string>
);

export function BrainView({
  sidebarCollapsed,
  onToggleSidebar,
  onOpenBotChat,
}: BrainViewProps) {
  const [section, setSection] = useState<BrainSection>("base");

  // Wiki state
  const [folders, setFolders] = useState<WikiFolder[]>(() => INITIAL_FOLDERS);
  const [pages, setPages] = useState<WikiPage[]>(() => INITIAL_WIKI_PAGES);
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>(
    () => ({
      "pref-cotegov": true,
      "info-orgao": true,
      legislacao: false,
      "licitacoes-contratos": false,
    })
  );
  const [wikiMode, setWikiMode] = useState<WikiMode>("overview");
  const [selectedFolderId, setSelectedFolderId] = useState<string>("pref-cotegov");
  const [selectedPageId, setSelectedPageId] = useState<string>("page-org-pastas");
  const [wikiSearch, setWikiSearch] = useState("");
  const [wikiFolderFilter, setWikiFolderFilter] = useState("all");
  const [isFileDragActive, setIsFileDragActive] = useState(false);
  const [semanticQuery, setSemanticQuery] = useState("");
  const [semanticMatches, setSemanticMatches] = useState<SemanticMatch[]>([]);
  const [semanticLoading, setSemanticLoading] = useState(false);
  const [semanticError, setSemanticError] = useState<string | null>(null);
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [editingPage, setEditingPage] = useState(false);
  const [editSummary, setEditSummary] = useState("");
  const [editBodyText, setEditBodyText] = useState("");
  const [backlinksOpen, setBacklinksOpen] = useState(true);
  const [tocOpen, setTocOpen] = useState(true);
  const [importingFile, setImportingFile] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<{
    kind: "success" | "warn" | "info";
    text: string;
  } | null>(null);

  // Wiki revision history drawer state
  const [versionDrawerOpen, setVersionDrawerOpen] = useState(false);
  const [pageVersions, setPageVersions] = useState<WikiPageVersion[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [versionsError, setVersionsError] = useState<string | null>(null);
  const [restoringVersionId, setRestoringVersionId] = useState<string | null>(
    null
  );

  // Create Page / Folder Modal
  const [modalKind, setModalKind] = useState<"page" | "folder" | null>(null);
  const [modalTitle, setModalTitle] = useState("");
  const [modalFolderId, setModalFolderId] = useState<string>("info-orgao");
  const [modalClassification, setModalClassification] =
    useState<SourceClassification>("Público");
  const [modalSummary, setModalSummary] = useState("");
  const [modalContent, setModalContent] = useState("");

  // Sobre mim state
  const [showAboutBanner, setShowAboutBanner] = useState(true);
  const [memoryRevisions, setMemoryRevisions] = useState<PersonalMemoryRevision[]>(
    () => INITIAL_MEMORY_REVISIONS
  );
  const [editingMemory, setEditingMemory] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [memoryDraft, setMemoryDraft] = useState(
    () => INITIAL_MEMORY_REVISIONS[0].content
  );

  // Drive state
  const [showDriveBanner, setShowDriveBanner] = useState(true);
  const [driveItems, setDriveItems] = useState<DriveItem[]>(
    () => INITIAL_DRIVE_ITEMS
  );
  const [driveScope, setDriveScope] = useState("Drive do órgão");
  const [driveSearch, setDriveSearch] = useState("");
  const [driveType, setDriveType] = useState<"all" | DriveItem["kind"]>("all");
  const [driveLayout, setDriveLayout] = useState<"list" | "grid">("list");

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const idCounterRef = useRef(100);
  function nextId(prefix: string) {
    idCounterRef.current += 1;
    return `${prefix}-${idCounterRef.current}`;
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/workspace/wiki", { cache: "no-store" })
      .then(async (resp) => {
        if (cancelled || !resp.ok) return;
        const data = (await resp.json()) as { pages?: WikiPage[] };
        if (cancelled || !data.pages || data.pages.length === 0) return;
        setPages((prev) => {
          const map = new Map(prev.map((p) => [p.id, p]));
          for (const remote of data.pages!) {
            map.set(remote.id, remote);
          }
          return Array.from(map.values());
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  function persistWikiPage(page: WikiPage) {
    void fetch(`/api/workspace/wiki/${page.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: page }),
    }).catch(() => {});
  }

  function removePersistedWikiPage(pageId: string) {
    void fetch(`/api/workspace/wiki/${pageId}`, { method: "DELETE" }).catch(
      () => {}
    );
  }

  const activePages = useMemo(
    () => pages.filter((p) => !p.deletedAt),
    [pages]
  );

  const trashedPages = useMemo(
    () => pages.filter((p) => Boolean(p.deletedAt)),
    [pages]
  );

  const filteredTreePages = useMemo(() => {
    const q = wikiSearch.trim().toLowerCase();
    return activePages.filter(
      (p) =>
        (wikiFolderFilter === "all" || p.folderId === wikiFolderFilter) &&
        (!q || p.title.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q) ||
          p.summary.toLowerCase().includes(q))
    );
  }, [activePages, wikiFolderFilter, wikiSearch]);

  const documentFolders = useMemo(
    () => folders.filter((folder) => activePages.some((page) => page.folderId === folder.id)),
    [activePages, folders]
  );

  const brainSummary = `${activePages.length} ${activePages.length === 1 ? "documento" : "documentos"} · ${documentFolders.length} ${documentFolders.length === 1 ? "pasta" : "pastas"} · ${trashedPages.length} ${trashedPages.length === 1 ? "na lixeira" : "na lixeira"}`;

  function exportBrainBackup() {
    const backup = {
      documentos: activePages.map((page) => ({
        titulo: page.title,
        pasta: folders.find((folder) => folder.id === page.folderId)?.name ?? "Documentos Importados",
        conteudo: page.sections.map((section) => [
          `## ${section.heading}`,
          ...(section.paragraphs ?? []),
          ...(section.bullets ?? []).map((bullet) => `- ${bullet}`),
        ].join("\n")).join("\n\n"),
        tags: [],
      })),
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `backup-cerebro-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function importBrainBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setImportingFile(true);
    setUploadNotice(null);
    try {
      const parsed: unknown = JSON.parse(await file.text());
      const docs = (parsed as { documentos?: unknown } | null)?.documentos;
      if (!Array.isArray(docs) || docs.some((doc) => {
        if (!doc || typeof doc !== "object") return true;
        const record = doc as Record<string, unknown>;
        const tags = record.tags;
        return typeof record.titulo !== "string" ||
          typeof record.pasta !== "string" ||
          typeof record.conteudo !== "string" ||
          !Array.isArray(tags) || tags.some((tag: unknown) => typeof tag !== "string");
      })) throw new Error("formato-invalido");

      const importedPages: WikiPage[] = [];
      for (const doc of docs as Array<{ titulo: string; pasta: string; conteudo: string; tags: string[] }>) {
        const folderName = doc.pasta.trim() || "Documentos Importados";
        let folder = folders.find((item) => item.name.toLowerCase() === folderName.toLowerCase());
        if (!folder) {
          folder = { id: nextId("folder"), name: folderName, description: "Pasta importada para a Base de Conhecimento." };
          setFolders((prev) => [...prev, folder!]);
          folders.push(folder);
        }
        const paragraphs = doc.conteudo.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
        const page: WikiPage = {
          id: nextId("page-imp"), code: `IMP-${pages.length + importedPages.length + 1}`,
          folderId: folder.id, title: doc.titulo.trim(), summary: doc.tags.length ? `Tags: ${doc.tags.join(", ")}` : "Documento importado do backup do Cérebro.",
          version: "v1.0", revision: 1, updatedAt: new Date().toLocaleDateString("pt-BR"),
          classification: "Público", origin: "Backup do Cérebro", linkedBots: [], relatedPageIds: [],
          sections: [{ id: "conteudo-importado", heading: "Conteúdo", paragraphs: paragraphs.length ? paragraphs : [""] }],
        };
        const response = await fetch("/api/workspace/wiki", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ data: page }) });
        if (!response.ok) throw new Error("falha-importacao");
        importedPages.push(page);
      }
      setPages((prev) => [...importedPages, ...prev]);
      setUploadNotice({ kind: "success", text: `${importedPages.length} ${importedPages.length === 1 ? "documento importado" : "documentos importados"} no Cérebro.` });
    } catch {
      setUploadNotice({ kind: "warn", text: "Não foi possível importar o arquivo. Confira se ele é um backup válido do Cérebro." });
    } finally {
      setImportingFile(false);
    }
  }

  const currentFolder = useMemo(
    () => folders.find((f) => f.id === selectedFolderId) ?? folders[0],
    [folders, selectedFolderId]
  );

  const currentPage = useMemo(
    () => activePages.find((p) => p.id === selectedPageId) ?? activePages[0] ?? null,
    [activePages, selectedPageId]
  );

  const currentPageFolder = useMemo(
    () =>
      currentPage
        ? folders.find((f) => f.id === currentPage.folderId) ?? null
        : null,
    [currentPage, folders]
  );

  const backlinks = useMemo(() => {
    if (!currentPage) return [];
    return activePages.filter(
      (p) => p.id !== currentPage.id && p.relatedPageIds.includes(currentPage.id)
    );
  }, [activePages, currentPage]);

  const filteredDriveItems = useMemo(() => {
    const q = driveSearch.trim().toLowerCase();
    return driveItems.filter((item) => {
      if (driveType !== "all" && item.kind !== driveType) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.folderName.toLowerCase().includes(q)
      );
    });
  }, [driveItems, driveSearch, driveType]);

  function openPage(page: WikiPage) {
    setSelectedPageId(page.id);
    setSelectedFolderId(page.folderId);
    setExpandedFolders((prev) => ({ ...prev, [page.folderId]: true }));
    setWikiMode("page");
    setEditingPage(false);
    setVersionDrawerOpen(false);
  }

  function openFolder(folderId: string) {
    setSelectedFolderId(folderId);
    setExpandedFolders((prev) => ({ ...prev, [folderId]: true }));
    setWikiMode("folder");
    setEditingPage(false);
    setVersionDrawerOpen(false);
  }

  async function runSemanticSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = semanticQuery.trim();
    if (!query) {
      setSemanticMatches([]);
      setSemanticError(null);
      return;
    }

    setSemanticLoading(true);
    setSemanticError(null);
    try {
      const response = await fetch(
        `/api/workspace/wiki/semantic-search?q=${encodeURIComponent(query)}&top_k=5`,
        { cache: "no-store" }
      );
      if (!response.ok) throw new Error("search-failed");
      const data = (await response.json()) as { results?: SemanticMatch[] };
      setSemanticMatches(data.results ?? []);
    } catch {
      setSemanticMatches([]);
      setSemanticError(
        "Não foi possível realizar a busca inteligente agora. Verifique a conexão com o servidor e tente novamente."
      );
    } finally {
      setSemanticLoading(false);
    }
  }

  function openSemanticMatch(match: SemanticMatch) {
    const page = activePages.find(
      (candidate) =>
        (match.pageId && candidate.id === match.pageId) ||
        candidate.code === match.code
    );
    if (page) openPage(page);
  }

  function openVersionHistory(pageId: string) {
    setVersionDrawerOpen(true);
    setVersionsLoading(true);
    setVersionsError(null);
    setPageVersions([]);

    void fetch(`/api/workspace/wiki/${pageId}/versions`, { cache: "no-store" })
      .then(async (resp) => {
        if (!resp.ok) {
          setVersionsError(
            "Não foi possível carregar o histórico. Verifique se o servidor está ativo."
          );
          return;
        }
        const data = (await resp.json()) as { versions?: WikiPageVersion[] };
        setPageVersions(Array.isArray(data.versions) ? data.versions : []);
      })
      .catch(() => {
        setVersionsError(
          "Servidor offline ou indisponível. O histórico de revisões requer conexão com o servidor."
        );
      })
      .finally(() => {
        setVersionsLoading(false);
      });
  }

  function restorePageVersion(page: WikiPage, version: WikiPageVersion) {
    setRestoringVersionId(version.id);
    setVersionsError(null);

    void fetch(
      `/api/workspace/wiki/${page.id}/versions/${version.id}/restore`,
      { method: "POST" }
    )
      .then(async (resp) => {
        if (!resp.ok) {
          setVersionsError(
            "Não foi possível restaurar esta versão. Verifique se o servidor está ativo."
          );
          return;
        }
        const data = (await resp.json()) as {
          page?: Partial<WikiPage> & { content?: string };
          restoredFromVersion?: number;
        };
        const restoredFrom = data.restoredFromVersion ?? version.versionNumber;
        const remote = data.page;

        setPages((prev) =>
          prev.map((item) => {
            if (item.id !== page.id) return item;
            const nextSections =
              remote?.sections && remote.sections.length > 0
                ? remote.sections
                : [
                    {
                      id: "sec-restored",
                      heading: "Conteúdo restaurado",
                      paragraphs: version.content
                        .split(/\n{2,}/)
                        .map((p) => p.trim())
                        .filter(Boolean),
                    },
                  ];
            return {
              ...item,
              ...remote,
              id: item.id,
              title: remote?.title ?? version.title,
              revision:
                typeof remote?.revision === "number"
                  ? remote.revision
                  : item.revision + 1,
              updatedAt: "Hoje",
              sections: nextSections,
            };
          })
        );
        setEditingPage(false);
        setVersionDrawerOpen(false);
        setUploadNotice({
          kind: "success",
          text: `Versão v${restoredFrom} restaurada com sucesso.`,
        });
      })
      .catch(() => {
        setVersionsError(
          "Falha de conexão ao restaurar a versão. Tente novamente quando o servidor estiver online."
        );
      })
      .finally(() => {
        setRestoringVersionId(null);
      });
  }

  function startEditingCurrentPage() {
    if (!currentPage) return;
    setEditSummary(currentPage.summary);
    const serialized = currentPage.sections
      .map((sec) => {
        const lines: string[] = [`## ${sec.heading}`];
        if (sec.paragraphs) lines.push(...sec.paragraphs);
        if (sec.bullets) lines.push(...sec.bullets.map((b) => `- ${b}`));
        return lines.join("\n");
      })
      .join("\n\n");
    setEditBodyText(serialized);
    setEditingPage(true);
  }

  function saveCurrentPageEdit() {
    if (!currentPage) return;
    const rawBlocks = editBodyText
      .split(/\n(?=##\s)/)
      .map((b) => b.trim())
      .filter(Boolean);

    const parsedSections =
      rawBlocks.length > 0
        ? rawBlocks.map((block, idx) => {
            const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
            const firstLine = lines[0] ?? "";
            const heading = firstLine.startsWith("##")
              ? firstLine.replace(/^##\s*/, "")
              : `Seção ${idx + 1}`;
            const rest = firstLine.startsWith("##") ? lines.slice(1) : lines;
            const bullets = rest
              .filter((l) => l.startsWith("- "))
              .map((l) => l.slice(2).trim());
            const paragraphs = rest.filter((l) => !l.startsWith("- "));
            const existingTable = currentPage.sections[idx]?.table;
            return {
              id: `sec-${idx + 1}`,
              heading,
              paragraphs: paragraphs.length > 0 ? paragraphs : undefined,
              bullets: bullets.length > 0 ? bullets : undefined,
              table: existingTable,
            };
          })
        : currentPage.sections;

    const updatedPage: WikiPage = {
      ...currentPage,
      summary: editSummary.trim() || currentPage.summary,
      revision: currentPage.revision + 1,
      updatedAt: "Hoje",
      sections: parsedSections,
    };

    setPages((prev) =>
      prev.map((p) => (p.id === currentPage.id ? updatedPage : p))
    );
    persistWikiPage(updatedPage);
    setEditingPage(false);
  }

  function movePageToTrash(pageId: string) {
    setPages((prev) =>
      prev.map((p) => {
        if (p.id !== pageId) return p;
        const next = { ...p, deletedAt: "Hoje" };
        persistWikiPage(next);
        return next;
      })
    );
    setWikiMode("overview");
    setEditingPage(false);
  }

  function restorePageFromTrash(pageId: string) {
    setPages((prev) =>
      prev.map((p) => {
        if (p.id !== pageId) return p;
        const next = { ...p, deletedAt: undefined };
        persistWikiPage(next);
        return next;
      })
    );
  }

  function deletePagePermanently(pageId: string) {
    setPages((prev) => prev.filter((p) => p.id !== pageId));
    removePersistedWikiPage(pageId);
  }

  function handleModalSubmit(e: FormEvent) {
    e.preventDefault();
    const cleanTitle = modalTitle.trim();
    if (!cleanTitle) return;

    if (modalKind === "folder") {
      const newFolderId = nextId("folder");
      setFolders((prev) => [
        ...prev,
        {
          id: newFolderId,
          name: cleanTitle,
          description:
            modalSummary.trim() ||
            "Pasta criada localmente na Base de Conhecimento.",
        },
      ]);
      setSelectedFolderId(newFolderId);
      setExpandedFolders((prev) => ({ ...prev, [newFolderId]: true }));
      setWikiMode("folder");
    } else if (modalKind === "page") {
      const targetFolder = modalFolderId || folders[0]?.id || "info-orgao";
      const created: WikiPage = {
        id: nextId("page"),
        code: `DOC-${pages.length + 1}`,
        folderId: targetFolder,
        title: cleanTitle,
        summary:
          modalSummary.trim() ||
          "Registro criado localmente para consulta assistida dos agentes.",
        version: "v1.0",
        revision: 1,
        updatedAt: "Hoje",
        classification: modalClassification,
        origin: "Base de Conhecimento · Protótipo",
        linkedBots: ["gestao"],
        relatedPageIds: ["page-org-pastas"],
        sections: [
          {
            id: "conteudo-principal",
            heading: "Conteúdo principal",
            paragraphs: [
              modalContent.trim() ||
                "Adicione aqui orientações públicas, checklists ou regras internas sem dados pessoais.",
            ],
          },
        ],
      };
      setPages((prev) => [created, ...prev]);
      persistWikiPage(created);
      openPage(created);
    }

    setModalKind(null);
    setModalTitle("");
    setModalSummary("");
    setModalContent("");
  }

  function importPlainTextLocally(file: File, offlineFallback: boolean) {
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      const titleFromName = file.name.replace(/\.(md|txt)$/i, "");
      const targetFolder =
        wikiMode === "folder" ? selectedFolderId : folders[1]?.id ?? folders[0].id;
      const imported: WikiPage = {
        id: nextId("page-imp"),
        code: `IMP-${pages.length + 1}`,
        folderId: targetFolder,
        title: titleFromName,
        summary: `Importado de ${file.name} para consulta e revisão humana.`,
        version: "v1.0",
        revision: 1,
        updatedAt: "Hoje",
        classification: "Público",
        origin: `Importação local (${file.name})`,
        linkedBots: ["gestao", "pregoeiro"],
        relatedPageIds: ["page-org-pastas"],
        sections: [
          {
            id: "texto-importado",
            heading: "Conteúdo importado",
            paragraphs: text
              .split(/\n{2,}/)
              .map((p) => p.trim())
              .filter(Boolean)
              .slice(0, 8),
          },
        ],
      };
      setPages((prev) => [imported, ...prev]);
      persistWikiPage(imported);
      openPage(imported);
      setUploadNotice({
        kind: "info",
        text: offlineFallback
          ? `Documento "${file.name}" importado localmente (servidor de indexação offline).`
          : `Documento "${file.name}" importado localmente.`,
      });
      setImportingFile(false);
    };
    reader.onerror = () => {
      setUploadNotice({
        kind: "warn",
        text: `Não foi possível ler o arquivo "${file.name}".`,
      });
      setImportingFile(false);
    };
    reader.readAsText(file);
  }

  function handleImportFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    const isPlainTextFile =
      lowerName.endsWith(".md") || lowerName.endsWith(".txt");
    const isSupportedFile = [".pdf", ".docx", ".xlsx", ".md", ".txt"].some(
      (extension) => lowerName.endsWith(extension)
    );
    if (!isSupportedFile) {
      setUploadNotice({
        kind: "warn",
        text: `O arquivo "${file.name}" não pode ser importado. Use PDF, DOCX, XLSX, MD ou TXT.`,
      });
      return;
    }
    const activeFolder =
      wikiMode === "folder" ? currentFolder?.name : "";
    const targetFolderLabel = activeFolder || "Documentos Importados";

    setImportingFile(true);
    setUploadNotice(null);

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = dataUrl.indexOf(",");
      const content_base64 =
        commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;

      void fetch("/api/workspace/wiki/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: file.name,
          content_base64,
          folder: targetFolderLabel,
        }),
      })
        .then(async (resp) => {
          if (!resp.ok) {
            throw new Error(`upload_failed_${resp.status}`);
          }
          const data = (await resp.json()) as {
            page?: WikiPage;
            chunksIndexed?: number;
            vectorMode?: string;
          };
          if (!data.page) {
            throw new Error("invalid_upload_response");
          }
          const uploadedPage = data.page;
          setFolders((prev) => {
            if (prev.some((f) => f.id === uploadedPage.folderId)) return prev;
            return [
              ...prev,
              {
                id: uploadedPage.folderId,
                name: targetFolderLabel,
                description:
                  "Documentos importados e indexados na Base de Conhecimento.",
              },
            ];
          });
          setPages((prev) => {
            const exists = prev.some((p) => p.id === uploadedPage.id);
            if (exists) {
              return prev.map((p) =>
                p.id === uploadedPage.id ? uploadedPage : p
              );
            }
            return [uploadedPage, ...prev];
          });
          openPage(uploadedPage);
          setUploadNotice({
            kind: "success",
            text: `Documento "${file.name}" importado e pronto para consulta.`,
          });
          setImportingFile(false);
        })
        .catch(() => {
          if (isPlainTextFile) {
            importPlainTextLocally(file, true);
          } else {
            setUploadNotice({
              kind: "warn",
              text: `Não foi possível indexar "${file.name}": o servidor está offline ou indisponível. Arquivos PDF, DOCX e XLSX exigem o servidor ativo.`,
            });
            setImportingFile(false);
          }
        });
    };
    reader.onerror = () => {
      setUploadNotice({
        kind: "warn",
        text: `Não foi possível ler o arquivo "${file.name}".`,
      });
      setImportingFile(false);
    };
    reader.readAsDataURL(file);
  }

  function handleWikiDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setIsFileDragActive(true);
  }

  function handleWikiDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsFileDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (!file) return;
    handleImportFile({
      target: { files: event.dataTransfer.files, value: "" },
    } as ChangeEvent<HTMLInputElement>);
  }

  function handleSaveMemoryRevision() {
    const newRev: PersonalMemoryRevision = {
      id: nextId("rev"),
      date: "Hoje · salvo agora",
      note: "Atualização manual das preferências",
      content: { ...memoryDraft },
    };
    setMemoryRevisions((prev) => [newRev, ...prev]);
    setEditingMemory(false);
  }

  function addDriveSample(kind: "folder" | "pdf") {
    const item: DriveItem =
      kind === "folder"
        ? {
            id: nextId("drv-f"),
            name: `Nova Pasta ${driveItems.length + 1}`,
            kind: "folder",
            folderName: driveScope,
            sizeLabel: "0 arquivos",
            updatedAt: "Hoje",
            classification: "Interno",
            indexed: true,
            piiChecked: true,
          }
        : {
            id: nextId("drv-file"),
            name: `Normativa-Publica-${driveItems.length + 1}.pdf`,
            kind: "pdf",
            folderName: "Manuais Internos",
            sizeLabel: "320 KB",
            updatedAt: "Hoje",
            classification: "Público",
            indexed: true,
            piiChecked: true,
          };
    setDriveItems((prev) => [item, ...prev]);
  }

  // Graph node layout coordinates for SVG
  const graphNodes = useMemo(() => {
    const cx = 360;
    const cy = 185;
    const radius = 135;
    return activePages.map((p, index) => {
      const angle = (index / Math.max(activePages.length, 1)) * Math.PI * 2 - Math.PI / 2;
      return {
        page: p,
        x: Math.round(cx + Math.cos(angle) * radius),
        y: Math.round(cy + Math.sin(angle) * radius),
      };
    });
  }, [activePages]);

  const currentMemory = memoryRevisions[0];

  return (
    <>
      <input
        accept=".pdf,.docx,.xlsx,.md,.txt"
        className={styles.hiddenInput}
        onChange={handleImportFile}
        ref={fileInputRef}
        type="file"
      />

      {/* 1. Secondary Sidebar: Cérebro */}
      {!sidebarCollapsed ? (
        <aside aria-label="Navegação do Cérebro" className={styles.sidebar}>
          <div className={styles.sidebarHeader}>
            <h1>Cérebro</h1>
            <button
              aria-label="Recolher barra lateral"
              className={styles.collapseBtn}
              onClick={() => onToggleSidebar(true)}
              title="Recolher barra lateral"
              type="button"
            >
              «
            </button>
          </div>

          <nav aria-label="Seções do Cérebro" className={styles.viewNav}>
            <button
              className={`${styles.viewNavItem} ${
                section === "sobre" ? styles.viewNavItemActive : ""
              }`}
              onClick={() => setSection("sobre")}
              type="button"
            >
              <svg aria-hidden="true" fill="none" height="15" viewBox="0 0 24 24" width="15">
                <circle cx="12" cy="8" r="3.5" stroke="currentColor" strokeWidth="1.7" />
                <path
                  d="M5 19.5a7 7 0 0 1 14 0"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeWidth="1.7"
                />
              </svg>
              <span>Sobre mim</span>
            </button>

            <button
              className={`${styles.viewNavItem} ${
                section === "base" ? styles.viewNavItemActive : ""
              }`}
              onClick={() => setSection("base")}
              type="button"
            >
              <svg aria-hidden="true" fill="none" height="15" viewBox="0 0 24 24" width="15">
                <path
                  d="M4 5.5A2.5 2.5 0 0 1 6.5 3H12v17H6.5A2.5 2.5 0 0 0 4 21.5v-16ZM20 5.5A2.5 2.5 0 0 0 17.5 3H12v17h5.5a2.5 2.5 0 0 1 2.5 1.5v-16Z"
                  stroke="currentColor"
                  strokeLinejoin="round"
                  strokeWidth="1.65"
                />
              </svg>
              <span>Base de Conhecimento</span>
            </button>

            <button
              className={`${styles.viewNavItem} ${
                section === "drive" ? styles.viewNavItemActive : ""
              }`}
              onClick={() => setSection("drive")}
              type="button"
            >
              <svg aria-hidden="true" fill="none" height="15" viewBox="0 0 24 24" width="15">
                <path
                  d="M4 13.5V17a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3.5M4 13.5l2.4-6.4A2 2 0 0 1 8.3 5.8h7.4a2 2 0 0 1 1.9 1.3L20 13.5M4 13.5h5l1.5 2h3l1.5-2h5"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.65"
                />
              </svg>
              <span>Drive</span>
            </button>
          </nav>
        </aside>
      ) : null}

      {/* 2. Main Inset Canvas */}
      <main className={styles.canvas}>
        {section === "base" ? (
          <div
            className={`${styles.wikiSplit} ${isFileDragActive ? styles.wikiSplitDragging : ""}`}
            onDragEnter={handleWikiDragOver}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsFileDragActive(false);
            }}
            onDragOver={handleWikiDragOver}
            onDrop={handleWikiDrop}
          >
            {isFileDragActive ? (
              <div aria-live="polite" className={styles.dropOverlay}>
                Solte o arquivo para indexar no Cérebro
              </div>
            ) : null}
            {/* Inner Wiki Tree Sidebar */}
            <div className={styles.wikiTreePane}>
              <div className={styles.wikiTreeHeader}>
                <div className={styles.wikiTreeTitleRow}>
                  {sidebarCollapsed ? (
                    <button
                      aria-label="Expandir barra lateral"
                      className={styles.microBtn}
                      onClick={() => onToggleSidebar(false)}
                      title="Expandir barra lateral"
                      type="button"
                    >
                      »
                    </button>
                  ) : null}
                  <span>BASE DE CONHECIMENTO</span>
                </div>

                <div className={styles.wikiTreeHeaderActions}>
                  <button className={styles.backupAction} onClick={exportBrainBackup} type="button">Exportar base</button>
                  <button className={styles.backupAction} disabled={importingFile} onClick={() => backupInputRef.current?.click()} type="button">Importar base</button>
                  <input accept=".json,application/json" aria-label="Importar base do Cérebro" className={styles.hiddenFileInput} onChange={importBrainBackup} ref={backupInputRef} type="file" />
                  <div className={styles.dropdownWrap}>
                    <button
                      aria-label="Criar página ou pasta"
                      className={styles.microBtn}
                      onClick={() => setCreateMenuOpen((prev) => !prev)}
                      title="Criar página ou pasta"
                      type="button"
                    >
                      +
                    </button>
                    {createMenuOpen ? (
                      <div className={styles.dropdownMenu}>
                        <button
                          onClick={() => {
                            setCreateMenuOpen(false);
                            setModalFolderId(selectedFolderId);
                            setModalKind("page");
                          }}
                          type="button"
                        >
                          Nova página
                        </button>
                        <button
                          onClick={() => {
                            setCreateMenuOpen(false);
                            setModalKind("folder");
                          }}
                          type="button"
                        >
                          Nova pasta
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className={styles.brainSummary} aria-label={`Resumo do Cérebro: ${brainSummary}`}>{brainSummary}</div>

              <input
                aria-label="Buscar na Base de Conhecimento"
                className={styles.wikiSearch}
                onChange={(e) => setWikiSearch(e.target.value)}
                placeholder="Buscar na Base de Conhecimento"
                type="search"
                value={wikiSearch}
              />

              <div
                aria-label="Filtrar documentos por pasta"
                className={styles.folderFilters}
              >
                <button
                  aria-pressed={wikiFolderFilter === "all"}
                  className={`${styles.folderFilterChip} ${wikiFolderFilter === "all" ? styles.folderFilterChipActive : ""}`}
                  onClick={() => setWikiFolderFilter("all")}
                  type="button"
                >
                  Todas
                </button>
                {documentFolders.map((folder) => (
                  <button
                    aria-pressed={wikiFolderFilter === folder.id}
                    className={`${styles.folderFilterChip} ${wikiFolderFilter === folder.id ? styles.folderFilterChipActive : ""}`}
                    key={folder.id}
                    onClick={() => setWikiFolderFilter(folder.id)}
                    type="button"
                  >
                    {folder.name}
                  </button>
                ))}
              </div>

              <div className={styles.wikiPrimaryNav}>
                <button
                  className={`${styles.wikiNavRow} ${
                    wikiMode === "overview" ? styles.wikiNavRowActive : ""
                  }`}
                  onClick={() => {
                    setWikiMode("overview");
                    setEditingPage(false);
                  }}
                  type="button"
                >
                  <svg aria-hidden="true" fill="none" height="14" viewBox="0 0 24 24" width="14">
                    <path
                      d="M4 5.5A2.5 2.5 0 0 1 6.5 3H12v17H6.5A2.5 2.5 0 0 0 4 21.5v-16ZM20 5.5A2.5 2.5 0 0 0 17.5 3H12v17h5.5a2.5 2.5 0 0 1 2.5 1.5v-16Z"
                      stroke="currentColor"
                      strokeLinejoin="round"
                      strokeWidth="1.7"
                    />
                  </svg>
                  <span>Visão geral</span>
                </button>

                <button
                  className={`${styles.wikiNavRow} ${
                    wikiMode === "graph" ? styles.wikiNavRowActive : ""
                  }`}
                  onClick={() => {
                    setWikiMode("graph");
                    setEditingPage(false);
                  }}
                  type="button"
                >
                  <svg aria-hidden="true" fill="none" height="14" viewBox="0 0 24 24" width="14">
                    <circle cx="12" cy="5" r="2.3" stroke="currentColor" strokeWidth="1.7" />
                    <circle cx="6" cy="18" r="2.3" stroke="currentColor" strokeWidth="1.7" />
                    <circle cx="18" cy="18" r="2.3" stroke="currentColor" strokeWidth="1.7" />
                    <path
                      d="M12 7.5v4m0 0-4.8 4.6m4.8-4.6 4.8 4.6"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeWidth="1.6"
                    />
                  </svg>
                  <span>Grafo</span>
                </button>

                <button
                  aria-pressed={wikiMode === "semantic"}
                  className={`${styles.wikiNavRow} ${
                    wikiMode === "semantic" ? styles.wikiNavRowActive : ""
                  }`}
                  onClick={() => {
                    setWikiMode("semantic");
                    setEditingPage(false);
                  }}
                  type="button"
                >
                  <span aria-hidden="true">🔎</span>
                  <span>Testar Busca Inteligente</span>
                </button>

                <button
                  className={`${styles.wikiNavRow} ${
                    wikiMode === "trash" ? styles.wikiNavRowActive : ""
                  }`}
                  onClick={() => {
                    setWikiMode("trash");
                    setEditingPage(false);
                  }}
                  type="button"
                >
                  <svg aria-hidden="true" fill="none" height="14" viewBox="0 0 24 24" width="14">
                    <path
                      d="M4 7h16M9.5 4h5M7 7l1 13h8l1-13"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="1.7"
                    />
                  </svg>
                  <span>Lixeira</span>
                  {trashedPages.length > 0 ? (
                    <span className={styles.treeBadge}>{trashedPages.length}</span>
                  ) : null}
                </button>
              </div>

              <div className={styles.treeSectionLabel}>Páginas</div>

              <div className={styles.treeList}>
                {folders.map((folder) => {
                  const isExpanded = Boolean(expandedFolders[folder.id]);
                  const folderPages = filteredTreePages.filter(
                    (p) => p.folderId === folder.id
                  );
                  const isFolderActive =
                    wikiMode === "folder" && selectedFolderId === folder.id;

                  return (
                    <div className={styles.treeFolderBlock} key={folder.id}>
                      <div
                        className={`${styles.treeFolderRow} ${
                          isFolderActive ? styles.treeItemSelected : ""
                        }`}
                      >
                        <button
                          aria-label={isExpanded ? "Recolher pasta" : "Expandir pasta"}
                          className={styles.treeChevron}
                          onClick={() =>
                            setExpandedFolders((prev) => ({
                              ...prev,
                              [folder.id]: !prev[folder.id],
                            }))
                          }
                          type="button"
                        >
                          {isExpanded ? "▾" : "▸"}
                        </button>
                        <button
                          className={styles.treeFolderBtn}
                          onClick={() => openFolder(folder.id)}
                          type="button"
                        >
                          <svg
                            aria-hidden="true"
                            className={styles.amberFolderIcon}
                            fill="none"
                            height="14"
                            viewBox="0 0 24 24"
                            width="14"
                          >
                            <path
                              d="M3.5 7.5A2.5 2.5 0 0 1 6 5h4l2 2h6a2.5 2.5 0 0 1 2.5 2.5v7.5A2.5 2.5 0 0 1 18 19.5H6a2.5 2.5 0 0 1-2.5-2.5v-9.5Z"
                              stroke="currentColor"
                              strokeLinejoin="round"
                              strokeWidth="1.8"
                            />
                          </svg>
                          <span>{folder.name}</span>
                        </button>
                      </div>

                      {isExpanded ? (
                        <div className={styles.treeChildren}>
                          {folderPages.map((pg) => {
                            const isPageActive =
                              wikiMode === "page" && selectedPageId === pg.id;
                            return (
                              <button
                                className={`${styles.treePageRow} ${
                                  isPageActive ? styles.treeItemSelected : ""
                                }`}
                                key={pg.id}
                                onClick={() => openPage(pg)}
                                type="button"
                              >
                                <svg
                                  aria-hidden="true"
                                  className={styles.blueDocIcon}
                                  fill="none"
                                  height="14"
                                  viewBox="0 0 24 24"
                                  width="14"
                                >
                                  <path
                                    d="M6 3.5h8l4 4V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z"
                                    stroke="currentColor"
                                    strokeLinejoin="round"
                                    strokeWidth="1.7"
                                  />
                                  <path
                                    d="M9 12h6M9 15.5h4"
                                    stroke="currentColor"
                                    strokeLinecap="round"
                                    strokeWidth="1.7"
                                  />
                                </svg>
                                <span>{pg.title}</span>
                              </button>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right Wiki Main Area */}
            <div className={styles.wikiContentPane}>
              {uploadNotice ? (
                <div
                  className={`${styles.uploadBanner} ${
                    uploadNotice.kind === "success"
                      ? styles.uploadBannerSuccess
                      : uploadNotice.kind === "warn"
                        ? styles.uploadBannerWarn
                        : styles.uploadBannerInfo
                  }`}
                  role="status"
                >
                  <span>{uploadNotice.text}</span>
                  <button
                    aria-label="Fechar aviso"
                    className={styles.uploadBannerClose}
                    onClick={() => setUploadNotice(null)}
                    type="button"
                  >
                    ✕
                  </button>
                </div>
              ) : null}

              {wikiMode === "semantic" ? (
                <div className={styles.overviewWrap}>
                  <div className={styles.overviewHeader}>
                    <div>
                      <h1>Testar Busca Inteligente</h1>
                      <p>
                        Faça uma pergunta sobre políticas, serviços ou rotinas públicas e veja os trechos mais próximos na Base de Conhecimento.
                      </p>
                    </div>
                  </div>
                  <form className={styles.ragSearchForm} onSubmit={runSemanticSearch}>
                    <label className={styles.editorLabel} htmlFor="rag-question">
                      Pergunta
                      <input
                        id="rag-question"
                        maxLength={300}
                        onChange={(event) => setSemanticQuery(event.target.value)}
                        placeholder="Ex.: Quais documentos conferir na fiscalização de contratos?"
                        value={semanticQuery}
                      />
                    </label>
                    <button className={styles.whitePrimaryBtn} disabled={semanticLoading} type="submit">
                      {semanticLoading ? "Buscando…" : "Buscar trechos"}
                    </button>
                  </form>
                  {semanticError ? <div className={styles.ragEmpty} role="alert">{semanticError}</div> : null}
                  {!semanticLoading && !semanticError && semanticQuery.trim() && semanticMatches.length === 0 ? (
                    <div className={styles.ragEmpty} role="status">Nenhum trecho relevante encontrado. Tente reformular a pergunta.</div>
                  ) : null}
                  {semanticMatches.length > 0 ? (
                    <div aria-live="polite" className={styles.ragResults}>
                      {semanticMatches.map((match, index) => (
                        <article className={styles.ragResultCard} key={`${match.code}-${index}`}>
                          <div className={styles.ragResultTop}>
                            <span className={styles.ragScore}>{Math.round(match.score * 100)}% relevância</span>
                            <span className={styles.inlineCode}>{match.code}</span>
                          </div>
                          <h2>{match.title}</h2>
                          <p className={styles.ragSection}>{match.section}</p>
                          <p className={styles.ragExcerpt}>{match.excerpt}</p>
                          <div className={styles.ragResultActions}>
                            {activePages.some((page) => page.id === match.pageId || page.code === match.code) ? (
                              <button className={styles.secondaryDarkBtn} onClick={() => openSemanticMatch(match)} type="button">
                                Abrir documento
                              </button>
                            ) : <span className={styles.ragMissingPage}>Documento fora da árvore atual</span>}
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : wikiMode === "overview" || wikiMode === "folder" ? (
                <div className={styles.overviewWrap}>
                  <div className={styles.overviewHeader}>
                    <div>
                      <h1>
                        {wikiMode === "overview"
                          ? "Base de Conhecimento"
                          : currentFolder.name}
                      </h1>
                      <p>
                        {wikiMode === "overview"
                          ? "Abra uma página ou crie um registro com informações que o time e os agentes consultam com frequência."
                          : currentFolder.description}
                      </p>
                    </div>

                    <div className={styles.overviewActions}>
                      {wikiMode === "folder" && currentFolder.isSystemDefault ? (
                        <span className={styles.defaultBadge}>
                          🔒 Item padrão da Base
                        </span>
                      ) : null}
                      <button
                        className={styles.secondaryDarkBtn}
                        disabled={importingFile}
                        onClick={() => fileInputRef.current?.click()}
                        title="Importar PDF, DOCX, XLSX, CSV ou texto para a Base de Conhecimento"
                        type="button"
                      >
                        {importingFile ? "Indexando…" : "↑ Importar PDF/DOCX/XLSX"}
                      </button>
                      <button
                        className={styles.whitePrimaryBtn}
                        onClick={() => {
                          setModalFolderId(
                            wikiMode === "folder"
                              ? currentFolder.id
                              : folders[1]?.id ?? folders[0].id
                          );
                          setModalKind("page");
                        }}
                        type="button"
                      >
                        + Nova página
                      </button>
                    </div>
                  </div>

                  {/* Páginas Section */}
                  <div className={styles.overviewBlock}>
                    <div className={styles.blockLabelRow}>
                      <span>Páginas</span>
                      <span className={styles.mutedNum}>
                        {wikiMode === "overview"
                          ? activePages.length
                          : activePages.filter(
                              (p) => p.folderId === currentFolder.id
                            ).length}
                      </span>
                    </div>

                    {(() => {
                      const visiblePages =
                        wikiMode === "overview"
                          ? activePages.slice(0, 4)
                          : activePages.filter(
                              (p) => p.folderId === currentFolder.id
                            );
                      if (visiblePages.length === 0) {
                        return (
                          <div className={styles.dashedEmpty}>
                            Nenhuma página nesta pasta.
                          </div>
                        );
                      }
                      return (
                        <div className={styles.stackedList}>
                          {visiblePages.map((pg) => (
                            <button
                              className={styles.stackedRow}
                              key={pg.id}
                              onClick={() => openPage(pg)}
                              type="button"
                            >
                              <div className={styles.stackedRowLeft}>
                                <svg
                                  aria-hidden="true"
                                  className={styles.blueDocIcon}
                                  fill="none"
                                  height="15"
                                  viewBox="0 0 24 24"
                                  width="15"
                                >
                                  <path
                                    d="M6 3.5h8l4 4V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z"
                                    stroke="currentColor"
                                    strokeLinejoin="round"
                                    strokeWidth="1.7"
                                  />
                                </svg>
                                <strong>{pg.title}</strong>
                                <span className={styles.inlineCode}>{pg.code}</span>
                              </div>
                              <span className={styles.stackedMeta}>
                                Rev. {pg.revision} · {pg.classification}
                              </span>
                            </button>
                          ))}
                        </div>
                      );
                    })()}
                  </div>

                  {/* 2-Column Bottom Grid: Pastas + Grafo */}
                  {wikiMode === "overview" ? (
                    <div className={styles.twoColOverview}>
                      <div className={styles.overviewBlock}>
                        <div className={styles.blockLabelRow}>
                          <span>Pastas</span>
                          <span className={styles.mutedNum}>{folders.length}</span>
                        </div>
                        <div className={styles.stackedList}>
                          {folders.map((f) => (
                            <button
                              className={styles.stackedRow}
                              key={f.id}
                              onClick={() => openFolder(f.id)}
                              type="button"
                            >
                              <div className={styles.stackedRowLeft}>
                                <svg
                                  aria-hidden="true"
                                  className={styles.mutedFolderIcon}
                                  fill="none"
                                  height="15"
                                  viewBox="0 0 24 24"
                                  width="15"
                                >
                                  <path
                                    d="M3.5 7.5A2.5 2.5 0 0 1 6 5h4l2 2h6a2.5 2.5 0 0 1 2.5 2.5v7.5A2.5 2.5 0 0 1 18 19.5H6a2.5 2.5 0 0 1-2.5-2.5v-9.5Z"
                                    stroke="currentColor"
                                    strokeLinejoin="round"
                                    strokeWidth="1.7"
                                  />
                                </svg>
                                <strong>{f.name}</strong>
                              </div>
                              <span className={styles.stackedMeta}>
                                {
                                  activePages.filter((p) => p.folderId === f.id)
                                    .length
                                }{" "}
                                pág.
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className={styles.overviewBlock}>
                        <div className={styles.blockLabelRow}>
                          <span>Grafo</span>
                        </div>
                        <button
                          className={styles.graphCardBtn}
                          onClick={() => setWikiMode("graph")}
                          type="button"
                        >
                          <svg aria-hidden="true" fill="none" height="22" viewBox="0 0 24 24" width="22">
                            <circle cx="12" cy="5" r="2.5" stroke="currentColor" strokeWidth="1.8" />
                            <circle cx="5.5" cy="18" r="2.5" stroke="currentColor" strokeWidth="1.8" />
                            <circle cx="18.5" cy="18" r="2.5" stroke="currentColor" strokeWidth="1.8" />
                            <path
                              d="M12 7.5v4.2m0 0-5 4.3m5-4.3 5 4.3"
                              stroke="currentColor"
                              strokeLinecap="round"
                              strokeWidth="1.7"
                            />
                          </svg>
                          <span>Ver conexões entre páginas</span>
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : wikiMode === "page" && currentPage ? (
                <div className={styles.docViewWrap}>
                  {/* Top Breadcrumb + Utility Bar */}
                  <div className={styles.docTopBar}>
                    <div className={styles.breadcrumb}>
                      <button
                        onClick={() => setWikiMode("overview")}
                        type="button"
                      >
                        Base de Conhecimento
                      </button>
                      <span>›</span>
                      {currentPageFolder ? (
                        <button
                          onClick={() => openFolder(currentPageFolder.id)}
                          type="button"
                        >
                          {currentPageFolder.name}
                        </button>
                      ) : null}
                    </div>

                    <div className={styles.docTopActions}>
                      {editingPage ? (
                        <>
                          <button
                            className={styles.whitePrimaryBtn}
                            onClick={saveCurrentPageEdit}
                            type="button"
                          >
                            Salvar revisão
                          </button>
                          <button
                            className={styles.secondaryDarkBtn}
                            onClick={() => setEditingPage(false)}
                            type="button"
                          >
                            Cancelar
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            className={styles.secondaryDarkBtn}
                            onClick={() => openVersionHistory(currentPage.id)}
                            title="Ver histórico de revisões desta página"
                            type="button"
                          >
                            Histórico
                          </button>
                          <button
                            aria-label="Editar página"
                            className={styles.iconActionBtn}
                            onClick={startEditingCurrentPage}
                            title="Editar página"
                            type="button"
                          >
                            ✎
                          </button>
                        </>
                      )}

                      {currentPage.isSystemDefault ? (
                        <span className={styles.defaultBadge}>
                          🔒 Item padrão da Base
                        </span>
                      ) : (
                        <span className={styles.defaultBadge}>
                          {currentPage.classification} · {currentPage.version}
                        </span>
                      )}

                      <button
                        aria-label="Nova página nesta pasta"
                        className={styles.iconActionBtn}
                        onClick={() => {
                          setModalFolderId(currentPage.folderId);
                          setModalKind("page");
                        }}
                        title="Nova página nesta pasta"
                        type="button"
                      >
                        +
                      </button>

                      {!currentPage.isSystemDefault ? (
                        <button
                          aria-label="Mover para lixeira"
                          className={styles.iconActionBtn}
                          onClick={() => movePageToTrash(currentPage.id)}
                          title="Mover para lixeira"
                          type="button"
                        >
                          🗑
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {/* 2-Column Document Reader + Floating Right TOC */}
                  <div className={styles.docBodyGrid}>
                    <article className={styles.docCard}>
                      <h1 className={styles.docTitle}>{currentPage.title}</h1>
                      <p className={styles.docRevision}>
                        Revisão {currentPage.revision} · {currentPage.code} ·{" "}
                        {currentPage.origin}
                      </p>

                      {editingPage ? (
                        <div className={styles.inlineEditor}>
                          <label className={styles.editorLabel}>
                            Resumo da página
                            <input
                              onChange={(e) => setEditSummary(e.target.value)}
                              type="text"
                              value={editSummary}
                            />
                          </label>
                          <label className={styles.editorLabel}>
                            Conteúdo (use `## Título` para seções e `- item` para listas)
                            <textarea
                              onChange={(e) => setEditBodyText(e.target.value)}
                              rows={14}
                              value={editBodyText}
                            />
                          </label>
                        </div>
                      ) : (
                        <>
                          <p className={styles.docSummary}>{currentPage.summary}</p>
                          <div className={styles.docDivider} />

                          {currentPage.sections.map((sec) => (
                            <section
                              className={styles.docSection}
                              id={sec.id}
                              key={sec.id}
                            >
                              <h2>{sec.heading}</h2>

                              {sec.paragraphs?.map((para, idx) => (
                                <p className={styles.docParagraph} key={idx}>
                                  {para}
                                </p>
                              ))}

                              {sec.table ? (
                                <div className={styles.tableWrap}>
                                  <table className={styles.docTable}>
                                    <thead>
                                      <tr>
                                        {sec.table.headers.map((h) => (
                                          <th key={h}>{h}</th>
                                        ))}
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {sec.table.rows.map((row, rIdx) => (
                                        <tr key={rIdx}>
                                          {row.map((cell, cIdx) => (
                                            <td key={cIdx}>{cell}</td>
                                          ))}
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              ) : null}

                              {sec.bullets ? (
                                <ul className={styles.docBullets}>
                                  {sec.bullets.map((b, bIdx) => (
                                    <li key={bIdx}>{b}</li>
                                  ))}
                                </ul>
                              ) : null}
                            </section>
                          ))}

                          {/* Linked Bots Footer */}
                          <div className={styles.docFooterBlock}>
                            <span className={styles.docFooterLabel}>
                              Agentes que consultam esta página
                            </span>
                            <div className={styles.botPillsRow}>
                              {currentPage.linkedBots.map((botId) => (
                                <button
                                  className={styles.secondaryDarkBtn}
                                  key={botId}
                                  onClick={() => onOpenBotChat(botId)}
                                  type="button"
                                >
                                  Agente {BOT_NAME_MAP[botId]} →
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Backlinks Disclosure */}
                          <div className={styles.backlinksBox}>
                            <button
                              className={styles.backlinksToggle}
                              onClick={() => setBacklinksOpen((prev) => !prev)}
                              type="button"
                            >
                              <span>
                                {backlinksOpen ? "▾" : "▸"} Páginas que citam esta
                                página ({backlinks.length})
                              </span>
                            </button>
                            {backlinksOpen ? (
                              backlinks.length === 0 ? (
                                <p className={styles.backlinksEmpty}>
                                  Nenhuma outra página referencia este registro ainda.
                                </p>
                              ) : (
                                <div className={styles.backlinksList}>
                                  {backlinks.map((bp) => (
                                    <button
                                      className={styles.backlinkItem}
                                      key={bp.id}
                                      onClick={() => openPage(bp)}
                                      type="button"
                                    >
                                      <span>{bp.title}</span>
                                      <small>{bp.code}</small>
                                    </button>
                                  ))}
                                </div>
                              )
                            ) : null}
                          </div>
                        </>
                      )}
                    </article>

                    {/* Right-Hand Floating Table of Contents */}
                    <aside className={styles.tocPane}>
                      <button
                        className={styles.tocHeader}
                        onClick={() => setTocOpen((prev) => !prev)}
                        type="button"
                      >
                        <span>
                          {tocOpen ? "▾" : "▸"} Nesta página{" "}
                          {currentPage.sections.length + 1}
                        </span>
                      </button>

                      {tocOpen ? (
                        <nav aria-label="Sumário da página" className={styles.tocList}>
                          <a className={styles.tocLink} href="#">
                            {currentPage.title}
                          </a>
                          {currentPage.sections.map((sec) => (
                            <a
                              className={styles.tocLink}
                              href={`#${sec.id}`}
                              key={sec.id}
                            >
                              {sec.heading}
                            </a>
                          ))}
                        </nav>
                      ) : null}
                    </aside>
                  </div>
                </div>
              ) : wikiMode === "graph" ? (
                <div className={styles.overviewWrap}>
                  <div className={styles.overviewHeader}>
                    <div>
                      <h1>Grafo de conexões</h1>
                      <p>
                        Visualize como normas, manuais e mapas de pasta se
                        conectam na Base de Conhecimento. Clique em qualquer nó
                        para abrir a página.
                      </p>
                    </div>
                    <button
                      className={styles.secondaryDarkBtn}
                      onClick={() => setWikiMode("overview")}
                      type="button"
                    >
                      Voltar à visão geral
                    </button>
                  </div>

                  <div className={styles.graphCanvasBox}>
                    <svg
                      aria-label="Grafo interativo das páginas da Base de Conhecimento"
                      className={styles.graphSvg}
                      viewBox="0 0 720 380"
                    >
                      {graphNodes.flatMap((fromNode) =>
                        fromNode.page.relatedPageIds.map((targetId) => {
                          const toNode = graphNodes.find(
                            (n) => n.page.id === targetId
                          );
                          if (!toNode) return null;
                          return (
                            <line
                              key={`${fromNode.page.id}-${toNode.page.id}`}
                              stroke="rgba(124, 106, 230, 0.35)"
                              strokeWidth="1.5"
                              x1={fromNode.x}
                              x2={toNode.x}
                              y1={fromNode.y}
                              y2={toNode.y}
                            />
                          );
                        })
                      )}

                      {graphNodes.map((node) => (
                        <g
                          className={styles.graphNode}
                          key={node.page.id}
                          onClick={() => openPage(node.page)}
                        >
                          <circle
                            cx={node.x}
                            cy={node.y}
                            fill={
                              node.page.isSystemDefault ? "#a78bfa" : "#60a5fa"
                            }
                            r="11"
                          />
                          <text
                            fill="currentColor"
                            fontSize="11"
                            fontWeight="600"
                            textAnchor="middle"
                            x={node.x}
                            y={node.y + 26}
                          >
                            {node.page.code} ·{" "}
                            {node.page.title.slice(0, 22)}
                            {node.page.title.length > 22 ? "…" : ""}
                          </text>
                        </g>
                      ))}
                    </svg>
                  </div>
                </div>
              ) : (
                <div className={styles.overviewWrap}>
                  <div className={styles.overviewHeader}>
                    <div>
                      <h1>Lixeira</h1>
                      <p>
                        Páginas removidas ficam disponíveis para restauração ou
                        exclusão permanente.
                      </p>
                    </div>
                  </div>

                  {trashedPages.length === 0 ? (
                    <div className={styles.dashedEmpty}>
                      A lixeira está vazia.
                    </div>
                  ) : (
                    <div className={styles.stackedList}>
                      {trashedPages.map((pg) => (
                        <div className={styles.stackedRowStatic} key={pg.id}>
                          <div>
                            <strong>{pg.title}</strong>
                            <p className={styles.trashMeta}>
                              {pg.code} · Removida: {pg.deletedAt}
                            </p>
                          </div>
                          <div className={styles.trashActions}>
                            <button
                              className={styles.secondaryDarkBtn}
                              onClick={() => restorePageFromTrash(pg.id)}
                              type="button"
                            >
                              Restaurar
                            </button>
                            <button
                              className={styles.dangerBtn}
                              onClick={() => deletePagePermanently(pg.id)}
                              type="button"
                            >
                              Excluir
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : section === "sobre" ? (
          <div className={styles.singleColScroll}>
            <div className={styles.singleColInner}>
              {showAboutBanner ? (
                <div className={styles.heroBanner}>
                  <div>
                    <h1>Sobre mim</h1>
                    <p>
                      Suas preferências, usadas pelos agentes nas suas conversas
                      nesta organização. Só você vê e edita.
                    </p>
                  </div>
                  <button
                    aria-label="Ocultar banner"
                    className={styles.hideBannerBtn}
                    onClick={() => setShowAboutBanner(false)}
                    title="Ocultar banner"
                    type="button"
                  >
                    ✕
                  </button>
                </div>
              ) : null}

              <div className={styles.aboutToolbar}>
                {editingMemory ? (
                  <>
                    <button
                      className={styles.whitePrimaryBtn}
                      onClick={handleSaveMemoryRevision}
                      type="button"
                    >
                      Salvar memória
                    </button>
                    <button
                      className={styles.secondaryDarkBtn}
                      onClick={() => {
                        setMemoryDraft(currentMemory.content);
                        setEditingMemory(false);
                      }}
                      type="button"
                    >
                      Cancelar
                    </button>
                  </>
                ) : (
                  <button
                    className={styles.secondaryDarkBtn}
                    onClick={() => {
                      setMemoryDraft(currentMemory.content);
                      setEditingMemory(true);
                    }}
                    type="button"
                  >
                    ✎ Editar
                  </button>
                )}

                <button
                  className={styles.secondaryDarkBtn}
                  onClick={() => setHistoryOpen((prev) => !prev)}
                  type="button"
                >
                  ↺ Histórico ({memoryRevisions.length})
                </button>
              </div>

              {historyOpen ? (
                <div className={styles.historyPanel}>
                  <h3>Histórico de revisões</h3>
                  {memoryRevisions.map((rev) => (
                    <div className={styles.historyRow} key={rev.id}>
                      <div>
                        <strong>{rev.note}</strong>
                        <span>{rev.date}</span>
                      </div>
                      <button
                        className={styles.secondaryDarkBtn}
                        onClick={() => {
                          setMemoryDraft(rev.content);
                          setEditingMemory(true);
                          setHistoryOpen(false);
                        }}
                        type="button"
                      >
                        Carregar
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}

              <article className={styles.memoryDocCard}>
                <h2>Memória</h2>

                {editingMemory ? (
                  <div className={styles.memoryEditStack}>
                    <label className={styles.editorLabel}>
                      Sobre mim
                      <textarea
                        onChange={(e) =>
                          setMemoryDraft((prev) => ({
                            ...prev,
                            sobreMim: e.target.value,
                          }))
                        }
                        rows={3}
                        value={memoryDraft.sobreMim}
                      />
                    </label>
                    <label className={styles.editorLabel}>
                      Meu trabalho
                      <textarea
                        onChange={(e) =>
                          setMemoryDraft((prev) => ({
                            ...prev,
                            meuTrabalho: e.target.value,
                          }))
                        }
                        rows={3}
                        value={memoryDraft.meuTrabalho}
                      />
                    </label>
                    <label className={styles.editorLabel}>
                      Contexto recorrente
                      <textarea
                        onChange={(e) =>
                          setMemoryDraft((prev) => ({
                            ...prev,
                            contextoRecorrente: e.target.value,
                          }))
                        }
                        rows={3}
                        value={memoryDraft.contextoRecorrente}
                      />
                    </label>
                    <label className={styles.editorLabel}>
                      Preferências
                      <textarea
                        onChange={(e) =>
                          setMemoryDraft((prev) => ({
                            ...prev,
                            preferencias: e.target.value,
                          }))
                        }
                        rows={3}
                        value={memoryDraft.preferencias}
                      />
                    </label>
                  </div>
                ) : (
                  <div className={styles.memorySections}>
                    <div>
                      <h3>Sobre mim</h3>
                      <p>{currentMemory.content.sobreMim}</p>
                    </div>
                    <div>
                      <h3>Meu trabalho</h3>
                      <p>{currentMemory.content.meuTrabalho}</p>
                    </div>
                    <div>
                      <h3>Contexto recorrente</h3>
                      <p>{currentMemory.content.contextoRecorrente}</p>
                    </div>
                    <div>
                      <h3>Preferências</h3>
                      <p>{currentMemory.content.preferencias}</p>
                    </div>
                  </div>
                )}
              </article>
            </div>
          </div>
        ) : (
          <div className={styles.singleColScroll}>
            <div className={styles.driveInner}>
              {showDriveBanner ? (
                <div className={styles.heroBanner}>
                  <div>
                    <h1>Drive</h1>
                    <p>
                      Arquivos e pastas da organização que você e os agentes podem
                      consultar com rastreabilidade.
                    </p>
                  </div>
                  <button
                    aria-label="Ocultar banner"
                    className={styles.hideBannerBtn}
                    onClick={() => setShowDriveBanner(false)}
                    title="Ocultar banner"
                    type="button"
                  >
                    ✕
                  </button>
                </div>
              ) : null}

              {/* Drive Toolbar */}
              <div className={styles.driveToolbar}>
                <select
                  aria-label="Escopo do Drive"
                  className={styles.driveSelect}
                  onChange={(e) => setDriveScope(e.target.value)}
                  value={driveScope}
                >
                  <option value="Drive do órgão">Drive do órgão</option>
                  <option value="Meus arquivos">Meus arquivos</option>
                </select>

                <input
                  aria-label="Buscar no Drive"
                  className={styles.driveSearch}
                  onChange={(e) => setDriveSearch(e.target.value)}
                  placeholder="Buscar no Drive..."
                  type="search"
                  value={driveSearch}
                />

                <select
                  aria-label="Filtrar por tipo"
                  className={styles.driveSelect}
                  onChange={(e) =>
                    setDriveType(e.target.value as "all" | DriveItem["kind"])
                  }
                  value={driveType}
                >
                  <option value="all">Qualquer tipo</option>
                  <option value="folder">Pastas</option>
                  <option value="pdf">PDF</option>
                  <option value="doc">Documentos</option>
                  <option value="sheet">Planilhas</option>
                </select>

                <div className={styles.viewToggleGroup}>
                  <button
                    className={
                      driveLayout === "list" ? styles.viewToggleActive : ""
                    }
                    onClick={() => setDriveLayout("list")}
                    type="button"
                  >
                    Lista
                  </button>
                  <button
                    className={
                      driveLayout === "grid" ? styles.viewToggleActive : ""
                    }
                    onClick={() => setDriveLayout("grid")}
                    type="button"
                  >
                    Grade
                  </button>
                </div>

                <button
                  className={styles.secondaryDarkBtn}
                  onClick={() => addDriveSample("folder")}
                  type="button"
                >
                  + Pasta
                </button>
                <button
                  className={styles.whitePrimaryBtn}
                  onClick={() => addDriveSample("pdf")}
                  type="button"
                >
                  + Arquivo
                </button>
              </div>

              {/* Drive Browser Container */}
              <div className={styles.driveBrowser}>
                {filteredDriveItems.length === 0 ? (
                  <div className={styles.dashedEmpty}>
                    Nenhum arquivo ou pasta encontrado.
                  </div>
                ) : driveLayout === "list" ? (
                  <div className={styles.stackedList}>
                    {filteredDriveItems.map((item) => (
                      <div className={styles.stackedRowStatic} key={item.id}>
                        <div className={styles.stackedRowLeft}>
                          <span className={styles.driveKindBadge}>
                            {item.kind === "folder"
                              ? "PASTA"
                              : item.kind.toUpperCase()}
                          </span>
                          <div>
                            <strong>{item.name}</strong>
                            <p className={styles.trashMeta}>
                              {item.folderName} · {item.sizeLabel} ·{" "}
                              {item.updatedAt}
                            </p>
                          </div>
                        </div>
                        <div className={styles.trashActions}>
                          <span className={styles.defaultBadge}>
                            {item.classification}
                          </span>
                          <button
                            className={styles.secondaryDarkBtn}
                            onClick={() =>
                              setDriveItems((prev) =>
                                prev.map((d) =>
                                  d.id === item.id
                                    ? { ...d, indexed: !d.indexed }
                                    : d
                                )
                              )
                            }
                            type="button"
                          >
                            {item.indexed ? "Indexado ✓" : "Ativar p/ agentes"}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className={styles.driveGrid}>
                    {filteredDriveItems.map((item) => (
                      <article className={styles.driveGridCard} key={item.id}>
                        <div className={styles.driveGridTop}>
                          <span className={styles.driveKindBadge}>
                            {item.kind === "folder"
                              ? "PASTA"
                              : item.kind.toUpperCase()}
                          </span>
                          <span className={styles.defaultBadge}>
                            {item.classification}
                          </span>
                        </div>
                        <strong>{item.name}</strong>
                        <p className={styles.trashMeta}>
                          {item.sizeLabel} · {item.updatedAt}
                        </p>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Right-side Drawer: Histórico de Revisões da Página Wiki */}
      {versionDrawerOpen && currentPage ? (
        <div
          aria-modal="true"
          className={styles.drawerOverlay}
          onClick={() => setVersionDrawerOpen(false)}
          role="dialog"
        >
          <aside
            aria-label="Histórico de revisões"
            className={styles.drawerPanel}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.drawerHeader}>
              <div>
                <h3>Histórico de revisões</h3>
                <p className={styles.drawerSubtitle}>{currentPage.title}</p>
              </div>
              <button
                aria-label="Fechar histórico"
                className={styles.microBtn}
                onClick={() => setVersionDrawerOpen(false)}
                type="button"
              >
                ✕
              </button>
            </div>

            <div className={styles.drawerBody}>
              {versionsLoading ? (
                <div className={styles.dashedEmpty}>
                  Carregando histórico de revisões…
                </div>
              ) : versionsError ? (
                <div className={styles.drawerError} role="alert">
                  {versionsError}
                </div>
              ) : pageVersions.length === 0 ? (
                <div className={styles.dashedEmpty}>
                  Nenhuma revisão salva no servidor para esta página ainda.
                  Salve uma edição para iniciar o histórico versionado.
                </div>
              ) : (
                <div className={styles.versionList}>
                  {pageVersions.map((ver, idx) => (
                    <article className={styles.versionCard} key={ver.id}>
                      <div className={styles.versionCardTop}>
                        <span className={styles.versionBadge}>
                          v{ver.versionNumber}
                        </span>
                        {idx === 0 ? (
                          <span className={styles.versionLatestTag}>Atual</span>
                        ) : null}
                        <span className={styles.versionDate}>
                          {formatVersionTimestamp(ver.createdAt)}
                        </span>
                      </div>

                      <strong className={styles.versionTitle}>
                        {ver.title}
                      </strong>
                      <p className={styles.versionAuthor}>Por {ver.author}</p>
                      <p className={styles.versionSnippet}>
                        {buildVersionSnippet(ver.content)}
                      </p>

                      <div className={styles.versionCardActions}>
                        <button
                          className={styles.secondaryDarkBtn}
                          disabled={restoringVersionId !== null}
                          onClick={() => restorePageVersion(currentPage, ver)}
                          type="button"
                        >
                          {restoringVersionId === ver.id
                            ? "Restaurando…"
                            : "Restaurar esta versão"}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      ) : null}

      {/* Modal: Nova página / Nova pasta */}
      {modalKind ? (
        <div
          aria-modal="true"
          className={styles.modalOverlay}
          onClick={() => setModalKind(null)}
          role="dialog"
        >
          <form
            className={styles.modalCard}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleModalSubmit}
          >
            <div className={styles.modalHeader}>
              <h3>
                {modalKind === "page"
                  ? "Nova página na Base de Conhecimento"
                  : "Nova pasta"}
              </h3>
              <button
                aria-label="Fechar"
                className={styles.microBtn}
                onClick={() => setModalKind(null)}
                type="button"
              >
                ✕
              </button>
            </div>

            <div className={styles.modalBody}>
              <label className={styles.editorLabel}>
                {modalKind === "page" ? "Título da página *" : "Nome da pasta *"}
                <input
                  autoFocus
                  onChange={(e) => setModalTitle(e.target.value)}
                  placeholder={
                    modalKind === "page"
                      ? "Ex.: Fluxo de Dispensa de Licitação"
                      : "Ex.: Portarias Municipais"
                  }
                  required
                  type="text"
                  value={modalTitle}
                />
              </label>

              {modalKind === "page" ? (
                <div className={styles.twoColFields}>
                  <label className={styles.editorLabel}>
                    Pasta
                    <select
                      onChange={(e) => setModalFolderId(e.target.value)}
                      value={modalFolderId}
                    >
                      {folders.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className={styles.editorLabel}>
                    Classificação
                    <select
                      onChange={(e) =>
                        setModalClassification(
                          e.target.value as SourceClassification
                        )
                      }
                      value={modalClassification}
                    >
                      <option value="Público">Público</option>
                      <option value="Interno">Interno</option>
                    </select>
                  </label>
                </div>
              ) : null}

              <label className={styles.editorLabel}>
                Descrição curta
                <input
                  onChange={(e) => setModalSummary(e.target.value)}
                  placeholder="Resumo de uma linha para facilitar a busca..."
                  type="text"
                  value={modalSummary}
                />
              </label>

              {modalKind === "page" ? (
                <label className={styles.editorLabel}>
                  Conteúdo inicial
                  <textarea
                    onChange={(e) => setModalContent(e.target.value)}
                    placeholder="Escreva as orientações, regras ou trechos de norma (sem dados pessoais)..."
                    rows={5}
                    value={modalContent}
                  />
                </label>
              ) : null}
            </div>

            <div className={styles.modalFooter}>
              <button
                className={styles.secondaryDarkBtn}
                onClick={() => setModalKind(null)}
                type="button"
              >
                Cancelar
              </button>
              <button className={styles.whitePrimaryBtn} type="submit">
                {modalKind === "page" ? "Criar página" : "Criar pasta"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </>
  );
}
