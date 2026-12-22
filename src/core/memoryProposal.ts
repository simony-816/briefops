import { randomBytes } from "node:crypto";
import path from "node:path";
import { BriefOpsError } from "./errors.js";
import { readWorkLog } from "./log.js";
import type { WorkLog } from "../schemas/log.js";
import { withWorkspaceLock } from "./lock.js";
import { addMemoryIfMissingUnlocked, parseMemoryEvidenceRefs } from "./memory.js";
import { formatDateStamp, normalizeName, slugForFilename, workspacePaths } from "./paths.js";
import { listFilesBySuffix, readTextFile, writeYamlFile } from "./storage.js";
import { requireWorkspace } from "./workspace.js";
import {
  memoryProposalSchema,
  type MemoryProposal,
  type MemoryProposalEntry,
  type MemoryProposalStatus
} from "../schemas/memoryProposal.js";
import YAML from "yaml";

export type ProposeMemoryFromLogOptions = {
  cwd?: string;
  fromLog: string;
};

export type ListMemoryProposalFilters = {
  cwd?: string;
  status?: MemoryProposalStatus | string;
  project?: string;
  skill?: string;
};

export const NO_MEMORY_PROPOSAL_CANDIDATES_PREFIX = "No memory proposal candidates found in log:";

export function isNoMemoryProposalCandidatesError(error: unknown): boolean {
  return error instanceof BriefOpsError &&
    error.message.startsWith(NO_MEMORY_PROPOSAL_CANDIDATES_PREFIX);
}

function proposalId(date = new Date()): string {
  return `memprop_${formatDateStamp(date)}_${randomBytes(3).toString("hex")}`;
}

// Legacy text hints may produce review drafts. They never authorize a write
// to active memory or change which structured fields are eligible.
function prefixedNotes(notes: string, prefix: "decision" | "fact"): string[] {
  return notes
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.toLowerCase().startsWith(`${prefix}:`))
    .map((line) => line.slice(prefix.length + 1).trim())
    .filter(Boolean);
}

function isIncidentCandidate(result: string): boolean {
  return /\b(missing|missed|failed|blocked|unverified|risk|violation|regression|incident|error|bug|failure)\b/i.test(result);
}

function isNormativeNextStep(value: string): boolean {
  return /\b(must|always|never|require|requires|required|policy|verify|check)\b/i.test(value);
}

function entry(options: {
  type: MemoryProposalEntry["type"];
  content: string;
  source: string;
  rationale: string;
  evidence?: MemoryProposalEntry["evidence"];
  origin?: MemoryProposalEntry["origin"];
  confidence?: MemoryProposalEntry["confidence"];
}): MemoryProposalEntry {
  const category = ({
    fact: "facts",
    decision: "decisions",
    lesson: "lessons",
    incident: "incidents",
    deprecated: "deprecated"
  } as const)[options.type];
  return {
    category,
    type: options.type,
    status: "active",
    content: options.content.trim(),
    source: options.source,
    tags: [],
    visibility: "private",
    exportable: false,
    evidence: options.evidence ?? [],
    rationale: options.rationale,
    origin: options.origin ?? "explicit",
    confidence: options.confidence ?? "verified",
    supersedes: []
  };
}

function evidenceFromLogFiles(files: string[]): MemoryProposalEntry["evidence"] {
  return parseMemoryEvidenceRefs(files.slice(0, 6));
}

async function writeProposal(cwd: string, proposal: MemoryProposal): Promise<string> {
  const filePath = path.join(
    workspacePaths(cwd).memoryProposals,
    `${proposal.id}-${slugForFilename(proposal.project ?? "global")}-${slugForFilename(
      proposal.worker ?? proposal.skill ?? "memory"
    )}.memory-proposal.yaml`
  );
  await writeYamlFile(filePath, proposal);
  return filePath;
}

export async function proposeMemoryFromLog(
  options: ProposeMemoryFromLogOptions
): Promise<{ path: string; proposal: MemoryProposal }> {
  const cwd = options.cwd ?? process.cwd();
  return withWorkspaceLock({ cwd, name: "memory-proposal" }, async () => {
    const log = await readWorkLog(cwd, options.fromLog);
    const proposal = buildLogProposal(log, { includeSuggestions: true });
    return { path: await writeProposal(cwd, proposal), proposal };
  });
}

// finish has already validated and saved this exact log. Reuse it rather than
// scanning the entire history or resolving "latest" after another write.
export async function proposeMemoryForFinish(options: {
  cwd: string;
  log: WorkLog;
  includeSuggestions: boolean;
  incidentResult: boolean;
}): Promise<{ path: string; proposal: MemoryProposal }> {
  const proposal = buildLogProposal(options.log, options);
  return withWorkspaceLock({ cwd: options.cwd, name: "memory-proposal" }, async () => ({
    path: await writeProposal(options.cwd, proposal),
    proposal
  }));
}

function buildLogProposal(
  log: WorkLog,
  options: { includeSuggestions: boolean; incidentResult?: boolean }
): MemoryProposal {
  const createdAt = new Date().toISOString();
  const evidence = evidenceFromLogFiles(log.files_changed);
  const proposals: MemoryProposalEntry[] = [
    ...log.lessons.map((lesson) =>
      entry({
        type: "lesson",
        content: lesson,
        source: log.id,
        rationale: "Extracted from work log lesson.",
        evidence
      })
    ),
    ...log.open_risks.map((risk) =>
      entry({
        type: "incident",
        content: risk,
        source: log.id,
        rationale: "Extracted from work log open risk.",
        evidence
      })
    ),
    ...log.decisions.map((decision) =>
      entry({
        type: "decision",
        content: decision,
        source: log.id,
        rationale: "Extracted from work log decision.",
        evidence
      })
    ),
    ...log.incidents.map((incident) =>
      entry({
        type: "incident",
        content: incident,
        source: log.id,
        rationale: "Extracted from work log incident.",
        evidence
      })
    )
  ].filter((item) => item.content.length > 0);

  // A translated result or next step must neither block explicit entries
  // nor silently add more items to an automatic local promotion.
  if (proposals.length === 0 || options.includeSuggestions) {
    const suggest = (type: MemoryProposalEntry["type"], content: string, rationale: string) => {
      proposals.push(entry({
        type, content, rationale, source: log.id, evidence,
        origin: "inferred", confidence: "unverified"
      }));
    };
    for (const step of log.next_steps.filter(isNormativeNextStep)) {
      suggest("decision", step, "Suggested from a work log next step.");
    }
    for (const type of ["decision", "fact"] as const) {
      for (const content of prefixedNotes(log.notes, type)) {
        suggest(type, content, `Suggested from work log note prefix: ${type}.`);
      }
    }
    if (options.incidentResult || isIncidentCandidate(log.result)) {
      suggest("incident", log.result, options.incidentResult
        ? "Suggested from a result marked with incident importance."
        : "Suggested from failure or risk language in the result.");
    }
  }

  if (proposals.length === 0) {
    throw new BriefOpsError(`${NO_MEMORY_PROPOSAL_CANDIDATES_PREFIX} ${log.id}`);
  }

  return memoryProposalSchema.parse({
    id: proposalId(new Date(createdAt)),
    created_at: createdAt,
    from_log: log.id,
    status: "proposed",
    project: log.project,
    skill: log.skill,
    worker: log.worker,
    items: proposals
  });
}

export async function readMemoryProposal(cwd: string, id: string): Promise<MemoryProposal> {
  await requireWorkspace(cwd);
  const normalized = id.trim().toLowerCase();
  try {
    const files = await listFilesBySuffix(workspacePaths(cwd).memoryProposals, ".memory-proposal.yaml");
    const filePath =
      normalized === "latest"
        ? [...files].sort().at(-1)
        : files.find((file) => path.basename(file).startsWith(normalizeName(id)));
    if (!filePath) {
      throw new BriefOpsError(`Memory proposal not found: ${id}`);
    }
    const parsed = YAML.parse(await readTextFile(filePath));
    const result = memoryProposalSchema.safeParse(parsed);
    if (!result.success) {
      throw new BriefOpsError(`Invalid memory proposal ${filePath}: ${result.error.message}`);
    }
    return result.data;
  } catch (error) {
    if (error instanceof BriefOpsError && error.message.startsWith("File not found")) {
      throw new BriefOpsError(`Memory proposal not found: ${id}`);
    }
    throw error;
  }
}

export async function readLatestProposedMemoryProposal(cwd = process.cwd()): Promise<MemoryProposal> {
  const proposals = await listMemoryProposals({
    cwd,
    status: "proposed"
  });
  const latest = proposals[0];
  if (!latest) {
    throw new BriefOpsError("No proposed memory proposals found.");
  }
  return latest;
}

export async function listMemoryProposals(
  filters: ListMemoryProposalFilters = {}
): Promise<MemoryProposal[]> {
  const cwd = filters.cwd ?? process.cwd();
  await requireWorkspace(cwd);
  const project = filters.project ? normalizeName(filters.project) : undefined;
  const skill = filters.skill ? normalizeName(filters.skill) : undefined;
  const files = await listFilesBySuffix(workspacePaths(cwd).memoryProposals, ".memory-proposal.yaml");
  const proposals = await Promise.all(
    files.map(async (filePath) => {
      const parsed = YAML.parse(await readTextFile(filePath));
      const result = memoryProposalSchema.safeParse(parsed);
      if (!result.success) {
        throw new BriefOpsError(`Invalid memory proposal ${filePath}: ${result.error.message}`);
      }
      return result.data;
    })
  );

  return proposals
    .filter((proposal) => (filters.status ? proposal.status === filters.status : true))
    .filter((proposal) => (project ? proposal.project === project : true))
    .filter((proposal) => (skill ? proposal.skill === skill : true))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function applyMemoryProposal(options: {
  cwd?: string;
  id: string;
}): Promise<{ proposal: MemoryProposal; created: number; skipped: number }> {
  const cwd = options.cwd ?? process.cwd();
  return withWorkspaceLock({ cwd, name: "memory" }, async () =>
    applyMemoryProposalUnlocked({
      ...options,
      cwd
    })
  );
}

export async function applyMemoryProposalUnlocked(options: {
  cwd?: string;
  id: string;
}): Promise<{ proposal: MemoryProposal; created: number; skipped: number }> {
  const cwd = options.cwd ?? process.cwd();
  const proposal = options.id.trim().toLowerCase() === "latest"
    ? await readLatestProposedMemoryProposal(cwd)
    : await readMemoryProposal(cwd, options.id);
  if (proposal.status !== "proposed") {
    throw new BriefOpsError(`Memory proposal is already ${proposal.status}: ${proposal.id}`);
  }

  let created = 0;
  let skipped = 0;
  for (const entry of proposal.items) {
    const result = await addMemoryIfMissingUnlocked({
      cwd,
      type: entry.type,
      project: proposal.project,
      skill: proposal.skill,
      content: entry.content,
      status: entry.status,
      tags: entry.tags,
      source: entry.source ?? proposal.from_log,
      visibility: entry.visibility,
      exportable: entry.exportable,
      evidence: entry.evidence,
      confidence: entry.confidence,
      last_verified_at: entry.last_verified_at,
      supersedes: entry.supersedes
    });
    if (result.created) {
      created += 1;
    } else {
      skipped += 1;
    }
  }

  const updated = {
    ...proposal,
    status: "applied" as const,
    applied_at: new Date().toISOString()
  };
  await writeProposal(cwd, updated);
  return { proposal: updated, created, skipped };
}

export async function rejectMemoryProposal(options: {
  cwd?: string;
  id: string;
}): Promise<MemoryProposal> {
  const cwd = options.cwd ?? process.cwd();
  return withWorkspaceLock({ cwd, name: "memory" }, async () => {
    const proposal = await readMemoryProposal(cwd, options.id);
    if (proposal.status !== "proposed") {
      throw new BriefOpsError(`Memory proposal is already ${proposal.status}: ${proposal.id}`);
    }

    const updated = {
      ...proposal,
      status: "rejected" as const,
      rejected_at: new Date().toISOString()
    };
    await writeProposal(cwd, updated);
    return updated;
  });
}
