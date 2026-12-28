import { searchKey, taskMatcher } from "./searchText.js";
import { listMemoryProposals } from "./memoryProposalList.js";
import type { WorkLog } from "../schemas/log.js";
import { listWorkLogs } from "./log.js";
import { readMemoryOnce } from "./resumeReads.js";
import { randomBytes } from "node:crypto";
import { BriefOpsError } from "./errors.js";
import { withWorkspaceLock } from "./lock.js";
import {
  memoryCategories,
  memoryFilePath,
  normalizeName,
  type MemoryCategory
} from "./paths.js";
import { estimateTokens } from "./tokens.js";
import { parseCommaList, readYamlFile, writeYamlFile } from "./storage.js";
import { requireWorkspace } from "./workspace.js";
import {
  memoryFileSchema,
  memoryItemSchema,
  memoryStatuses,
  memoryVisibilities,
  type MemoryFile,
  type MemoryEvidence,
  type MemoryItem,
  type MemoryStatus,
  type MemoryVisibility
} from "../schemas/memory.js";
import { filterMemoryForExport, normalizeExportPolicy, type ExportPolicy } from "./exportPolicy.js";

export { taskKeywords } from "./searchText.js";

const categoryToItemType: Record<MemoryCategory, MemoryItem["type"]> = {
  facts: "fact",
  decisions: "decision",
  lessons: "lesson",
  incidents: "incident",
  deprecated: "deprecated"
};

const singularToCategory: Record<string, MemoryCategory> = {
  fact: "facts",
  decision: "decisions",
  lesson: "lessons",
  incident: "incidents",
  deprecated: "deprecated"
};

export type AddMemoryOptions = {
  cwd?: string;
  type: string;
  project?: string;
  skill?: string;
  content: string;
  status?: string;
  tags?: string[] | string;
  source?: string;
  visibility?: string;
  exportable?: boolean;
  evidence?: MemoryEvidence[] | string[] | string;
  confidence?: "verified" | "unverified";
  last_verified_at?: string;
  supersedes?: string[];
};

export type ListMemoryFilters = {
  cwd?: string;
  type?: string;
  project?: string;
  skill?: string;
  status?: string;
  tag?: string;
};

export type SelectRelevantMemoryOptions = {
  cwd: string;
  project?: string;
  skill?: string;
  skills?: string[];
  worker?: string;
  task?: string;
  types?: string[];
  maxTokens: number;
  quotas?: Partial<Record<MemoryCategory, number>>;
  includeDeprecated?: boolean;
  exportPolicy?: ExportPolicy;
  includeUnverified?: boolean;
};

export type MemorySelection = {
  item: MemoryItem;
  score: number;
  tier: number;
  reason: string;
};

export function normalizeMemoryCategory(value: string): MemoryCategory {
  const normalized = value.trim().toLowerCase();
  if ((memoryCategories as readonly string[]).includes(normalized)) {
    return normalized as MemoryCategory;
  }

  const singular = singularToCategory[normalized];
  if (singular) {
    return singular;
  }

  throw new BriefOpsError(`Invalid memory type: ${value}`);
}

export function normalizeMemoryStatus(value?: string): MemoryStatus {
  const status = (value ?? "active").trim().toLowerCase();
  if ((memoryStatuses as readonly string[]).includes(status)) {
    return status as MemoryStatus;
  }

  throw new BriefOpsError(`Invalid memory status: ${value}`);
}

export function normalizeMemoryVisibility(value?: string): MemoryVisibility {
  const visibility = (value ?? "private").trim().toLowerCase();
  if ((memoryVisibilities as readonly string[]).includes(visibility)) {
    return visibility as MemoryVisibility;
  }

  throw new BriefOpsError(`Invalid memory visibility: ${value}`);
}

function parseEvidenceRef(value: string): MemoryEvidence | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }

  const [pathAndLines, sha256] = trimmed.split("#", 2);
  const lineMatch = pathAndLines.match(/^(.+):(\d+)(?:-(\d+))?$/);
  if (!lineMatch) {
    return {
      path: pathAndLines,
      sha256: sha256?.trim() || undefined
    };
  }

  const startLine = Number.parseInt(lineMatch[2], 10);
  const endLine = lineMatch[3] ? Number.parseInt(lineMatch[3], 10) : undefined;
  return {
    path: lineMatch[1],
    start_line: startLine,
    end_line: endLine,
    sha256: sha256?.trim() || undefined
  };
}

export function parseMemoryEvidenceRefs(
  value?: MemoryEvidence[] | string[] | string
): MemoryEvidence[] {
  const refs = Array.isArray(value) ? value : value ? [value] : [];
  const parsed = refs.flatMap((ref) => {
    if (typeof ref === "string") {
      const evidence = parseEvidenceRef(ref);
      return evidence ? [evidence] : [];
    }
    return [ref];
  });
  const seen = new Set<string>();
  return parsed.filter((evidence) => {
    const key = JSON.stringify(evidence);
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

async function readMemoryFile(cwd: string, category: MemoryCategory): Promise<MemoryFile> {
  return readYamlFile(memoryFilePath(cwd, category), memoryFileSchema, { items: [] });
}

async function writeMemoryFile(
  cwd: string,
  category: MemoryCategory,
  memoryFile: MemoryFile
): Promise<void> {
  await writeYamlFile(memoryFilePath(cwd, category), memoryFile);
}

export async function addMemoryIfMissing(options: AddMemoryOptions): Promise<{
  item: MemoryItem;
  created: boolean;
}> {
  const cwd = options.cwd ?? process.cwd();
  return withWorkspaceLock({ cwd, name: "memory" }, async () =>
    addMemoryIfMissingUnlocked({
      ...options,
      cwd
    })
  );
}

export async function addMemoryIfMissingUnlocked(options: AddMemoryOptions): Promise<{
  item: MemoryItem;
  created: boolean;
}> {
  const cwd = options.cwd ?? process.cwd();
  await requireWorkspace(cwd);

  const category = normalizeMemoryCategory(options.type);
  const project = options.project ? normalizeName(options.project) : undefined;
  const skill = options.skill ? normalizeName(options.skill) : undefined;
  const contentKey = memoryContentKey(options.content);
  const visibility = normalizeMemoryVisibility(options.visibility);
  const existing = (await readMemoryFile(cwd, category)).items.find(
    (item) =>
      item.project === project &&
      item.skill === skill &&
      item.type === categoryToItemType[category] &&
      item.visibility === visibility &&
      item.exportable === (options.exportable ?? false) &&
      memoryContentKey(item.content) === contentKey
  );

  if (existing) {
    return { item: existing, created: false };
  }

  return {
    item: await addMemoryUnlocked({
      ...options,
      cwd
    }),
    created: true
  };
}

export async function addMemory(options: AddMemoryOptions): Promise<MemoryItem> {
  const cwd = options.cwd ?? process.cwd();
  return withWorkspaceLock({ cwd, name: "memory" }, async () =>
    addMemoryUnlocked({
      ...options,
      cwd
    })
  );
}

export async function addMemoryUnlocked(options: AddMemoryOptions): Promise<MemoryItem> {
  const cwd = options.cwd ?? process.cwd();
  await requireWorkspace(cwd);

  const category = normalizeMemoryCategory(options.type);
  const memoryFile = await readMemoryFile(cwd, category);
  const tags = Array.isArray(options.tags) ? options.tags : parseCommaList(options.tags);
  const createdAt = new Date().toISOString();
  const item = memoryItemSchema.parse({
    id: `mem_${createdAt.replace(/[-:.TZ]/g, "").slice(0, 17)}_${randomBytes(3).toString(
      "hex"
    )}`,
    type: categoryToItemType[category],
    status: normalizeMemoryStatus(options.status),
    project: options.project ? normalizeName(options.project) : undefined,
    skill: options.skill ? normalizeName(options.skill) : undefined,
    content: options.content.trim(),
    source: options.source ?? "manual",
    created_at: createdAt,
    tags,
    visibility: normalizeMemoryVisibility(options.visibility),
    exportable: options.exportable ?? false,
    evidence: parseMemoryEvidenceRefs(options.evidence)
    ,confidence: options.confidence
    ,last_verified_at: options.last_verified_at
    ,supersedes: options.supersedes
  });

  memoryFile.items.push(item);
  await writeMemoryFile(cwd, category, memoryFile);
  return item;
}

export async function listMemory(filters: ListMemoryFilters = {}): Promise<MemoryItem[]> {
  const cwd = filters.cwd ?? process.cwd();
  await requireWorkspace(cwd);

  const categories = filters.type
    ? [normalizeMemoryCategory(filters.type)]
    : [...memoryCategories];
  const status = filters.status ? normalizeMemoryStatus(filters.status) : undefined;
  const project = filters.project ? normalizeName(filters.project) : undefined;
  const skill = filters.skill ? normalizeName(filters.skill) : undefined;
  const tag = filters.tag?.trim().normalize("NFC");
  const items = (
    await Promise.all(categories.map((category) =>
      readMemoryOnce(memoryFilePath(cwd, category), () => readMemoryFile(cwd, category))
    ))
  ).flatMap((file) => file.items);

  return items
    .filter((item) => (project ? item.project === project : true))
    .filter((item) => (skill ? item.skill === skill : true))
    .filter((item) => (status ? item.status === status : true))
    .filter((item) => (tag ? item.tags.some(value => value.normalize("NFC") === tag) : true))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

async function findMemoryById(
  cwd: string,
  id: string
): Promise<{ category: MemoryCategory; file: MemoryFile; item: MemoryItem; index: number }> {
  await requireWorkspace(cwd);

  for (const category of memoryCategories) {
    const file = await readMemoryFile(cwd, category);
    const index = file.items.findIndex((item) => item.id === id);
    if (index !== -1) {
      return {
        category,
        file,
        item: file.items[index],
        index
      };
    }
  }

  throw new BriefOpsError(`Memory item not found: ${id}`);
}

export async function showMemory(cwd: string, id: string): Promise<MemoryItem> {
  return (await findMemoryById(cwd, id)).item;
}

export async function updateMemoryStatus(options: {
  cwd?: string;
  id: string;
  status: string;
}): Promise<MemoryItem> {
  const cwd = options.cwd ?? process.cwd();
  return withWorkspaceLock({ cwd, name: "memory" }, async () => {
    const found = await findMemoryById(cwd, options.id);
    const updated = {
      ...found.item,
      status: normalizeMemoryStatus(options.status)
    };
    found.file.items[found.index] = updated;
    await writeMemoryFile(cwd, found.category, found.file);
    return updated;
  });
}

export function formatMemoryItem(item: MemoryItem): string {
  const parts = [
    item.project ? `project: ${item.project}` : undefined,
    item.skill ? `skill: ${item.skill}` : undefined,
    item.tags.length > 0 ? `tags: ${item.tags.join(",")}` : undefined,
    item.evidence.length > 0
      ? `evidence: ${item.evidence.slice(0, 2).map(formatEvidenceRef).join(",")}`
      : undefined
  ].filter(Boolean);
  const suffix = parts.length > 0 ? ` (${parts.join("; ")})` : "";

  return `- [${item.type}] ${item.content}${suffix}`;
}

export function formatEvidenceRef(evidence: MemoryEvidence): string {
  const lines = evidence.start_line
    ? `:${evidence.start_line}${evidence.end_line ? `-${evidence.end_line}` : ""}`
    : "";
  const sha = evidence.sha256 ? `#${evidence.sha256.slice(0, 12)}` : "";
  return `${evidence.path}${lines}${sha}`;
}

const typeWeights: Record<MemoryItem["type"], number> = {
  decision: 12,
  lesson: 10,
  incident: 8,
  fact: 6,
  deprecated: -100
};

const itemTypeToCategory: Record<MemoryItem["type"], MemoryCategory> = {
  fact: "facts",
  decision: "decisions",
  lesson: "lessons",
  incident: "incidents",
  deprecated: "deprecated"
};

function freshnessScore(createdAt: string): number {
  const created = Date.parse(createdAt);
  if (Number.isNaN(created)) {
    return 0;
  }

  const ageDays = (Date.now() - created) / 86_400_000;
  if (ageDays <= 30) {
    return 4;
  }
  return 0;
}

export function scoreMemoryItem(options: {
  item: MemoryItem;
  project?: string;
  skill?: string;
  skills?: string[];
  worker?: string;
  task?: string;
}, match = taskMatcher(options.task)): MemorySelection {
  const project = options.project ? normalizeName(options.project) : undefined;
  const skill = options.skill ? normalizeName(options.skill) : undefined;
  const skills = new Set([
    ...(skill ? [skill] : []),
    ...(options.skills ?? []).map(normalizeName)
  ]);
  const reasons: string[] = [];
  let score = 0;
  let tier = 0;

  const skillMatches = options.item.skill ? skills.has(options.item.skill) : false;
  if (project && options.item.project === project && skillMatches) {
    score += 50;
    tier = 3;
    reasons.push("project+skill");
  } else {
    if (project && options.item.project === project) {
      score += 35;
      tier = Math.max(tier, 2);
      reasons.push("project");
    }
    if (skillMatches) {
      score += 30;
      tier = Math.max(tier, 1);
      reasons.push("skill");
    }
  }

  if (options.worker && (skillMatches || options.item.source?.includes(options.worker))) {
    score += 20;
    reasons.push("worker-related");
  }

  const overlap = match([options.item.content, ...options.item.tags].join(" "));
  if (overlap.score > 0) {
    score += overlap.score;
    reasons.push(`task match: ${overlap.terms.join("/")}`);
  }

  score += typeWeights[options.item.type];
  reasons.push(`${options.item.type} type`);
  const fresh = freshnessScore(options.item.created_at);
  if (fresh > 0) {
    score += fresh;
    reasons.push(fresh === 10 ? "recent 30d" : "recent 90d");
  }
  if (options.item.status === "deprecated" || options.item.type === "deprecated") {
    score -= 100;
    reasons.push("deprecated penalty");
  }

  return {
    item: options.item,
    score,
    tier,
    reason: reasons.join(", ") || "no direct match"
  };
}

function memoryContentKey(text: string): string {
  return searchKey(text.trim());
}

// Project, type and private visibility are checked before constructing this
// key. Match the other duplicate fields used by addMemoryIfMissingUnlocked.
function incidentKey(skill: string | undefined, exportable: boolean, text: string): string {
  return JSON.stringify([skill, exportable, memoryContentKey(text)]);
}

// A risk and an incident can both be "explicit" proposals. Match an applied
// entry to the actual incident field on the same log, never to a draft alone.
async function approvedIncidentKeys(
  cwd: string, project: string, worker: string, logs: WorkLog[], candidates: Set<string>
): Promise<Set<string>> {
  const approved = new Set<string>();
  const explicitLogs = new Map(logs.filter(log => log.worker === worker && log.incidents.some(text =>
    candidates.has(incidentKey(log.skill, false, text)) || candidates.has(incidentKey(log.skill, true, text))
  )).map(log => [log.id, log]));
  if (!explicitLogs.size) return approved;

  for (const proposal of await listMemoryProposals({ cwd, project, status: "applied" })) {
    const log = explicitLogs.get(proposal.from_log);
    if (!log || proposal.worker !== worker || proposal.skill !== log.skill) continue;
    const recorded = new Set(log.incidents.map(memoryContentKey));
    for (const entry of proposal.items) {
      if (entry.type !== "incident" || entry.origin !== "explicit" || entry.status !== "active" ||
          entry.visibility !== "private" || entry.confidence !== "verified" ||
          (entry.source ?? proposal.from_log) !== log.id || !recorded.has(memoryContentKey(entry.content))) continue;
      approved.add(incidentKey(log.skill, entry.exportable, entry.content));
    }
  }
  return approved;
}

export async function withoutPastRisks(
  items: MemoryItem[], cwd: string, project?: string, worker?: string
): Promise<MemoryItem[]> {
  if (!project || !worker || !items.some(item => item.type === "incident" && item.source.startsWith("log_"))) {
    return items;
  }
  const scope = normalizeName(project);
  const owner = normalizeName(worker);
  // Deduplication is project-wide. The source risk may belong to a different
  // worker, but only this worker's latest log describes its current risks.
  const logs = await listWorkLogs({ cwd, project: scope, limit: Number.MAX_SAFE_INTEGER });
  const current = logs.find(log => log.worker === owner);
  const riskLogs = new Map(logs.filter(log => log !== current && log.open_risks.length).map(log => [log.id, log]));
  const hidden = new Map<MemoryItem, string>();
  for (const item of items) {
    if (item.type !== "incident" || item.visibility !== "private" || item.project !== scope) continue;
    const source = riskLogs.get(item.source);
    if (!source) continue;
    const content = memoryContentKey(item.content);
    const same = (text: string) => memoryContentKey(text) === content;
    if (source.open_risks.some(same) && !source.incidents.some(same)) {
      hidden.set(item, incidentKey(item.skill, item.exportable, item.content));
    }
  }
  if (!hidden.size) return items;
  // Duplicate applications keep the first source ID. Recover only the
  // approved exception, without mutating that ID or re-opening a risk.
  const approved = await approvedIncidentKeys(cwd, scope, owner, logs, new Set(hidden.values()));
  return items.filter(item => {
    const key = hidden.get(item);
    return key === undefined || approved.has(key);
  });
}

export async function selectRelevantMemory(
  options: SelectRelevantMemoryOptions
): Promise<{ items: MemoryItem[]; text: string; tokens: number; omitted: number; selections: MemorySelection[]; omittedSelections: MemorySelection[] }> {
  const types = options.types?.map(normalizeMemoryCategory);
  const exportPolicy = normalizeExportPolicy(options.exportPolicy);
  const allActive = await listMemory({ cwd: options.cwd, status: "active" });
  const supersededIds = new Set(allActive.flatMap((item) => item.supersedes));
  const active = filterMemoryForExport(allActive, exportPolicy);
  const candidates = active.filter((item) => {
    const category = itemTypeToCategory[item.type];
    if (options.project && item.project && item.project !== normalizeName(options.project)) return false;
    if (!options.includeUnverified && item.confidence === "unverified") return false;
    if (supersededIds.has(item.id)) return false;
    if (types && !types.includes(category)) {
      return false;
    }
    if (!options.includeDeprecated && category === "deprecated") {
      return false;
    }
    return true;
  });
  const relevant = exportPolicy === "shared-only" ? candidates
    : await withoutPastRisks(candidates, options.cwd, options.project, options.worker);
  const match = taskMatcher(options.task);
  const ordered = relevant
    .map((item) =>
      scoreMemoryItem({
        item,
        project: options.project,
        skill: options.skill,
        skills: options.skills,
        worker: options.worker,
        task: options.task
      }, match)
    )
    .filter((selection) => selection.score > 0)
    .sort(
      (a, b) =>
        b.tier - a.tier ||
        b.score - a.score ||
        b.item.created_at.localeCompare(a.item.created_at)
    );

  const selected: MemoryItem[] = [];
  const selections: MemorySelection[] = [];
  const quotaCounts = new Map<MemoryCategory, number>();
  let tokens = 0;

  for (const selection of ordered) {
    const item = selection.item;
    const category = itemTypeToCategory[item.type];
    const quota = options.quotas?.[category];
    if (quota !== undefined && (quotaCounts.get(category) ?? 0) >= quota) {
      continue;
    }

    const itemTokens = estimateTokens(formatMemoryItem(item));
    if (tokens + itemTokens > options.maxTokens) {
      continue;
    }

    selected.push(item);
    selections.push(selection);
    quotaCounts.set(category, (quotaCounts.get(category) ?? 0) + 1);
    tokens += itemTokens;
  }

  return {
    items: selected,
    text: selected.map(formatMemoryItem).join("\n"),
    tokens,
    omitted: ordered.length - selected.length,
    selections,
    omittedSelections: ordered.filter((selection) => !selected.some((item) => item.id === selection.item.id))
  };
}

export async function selectContinuityContext(options: SelectRelevantMemoryOptions): Promise<{
  items: MemoryItem[];
  text: string;
  tokens: number;
  omitted: number;
  selections: MemorySelection[];
  omittedSelections: MemorySelection[];
}> {
  return selectRelevantMemory({
    ...options,
    includeDeprecated: options.includeDeprecated ?? false,
    quotas: options.quotas ?? {
      facts: 3,
      decisions: 4,
      lessons: 5,
      incidents: 3,
      deprecated: 0
    }
  });
}
