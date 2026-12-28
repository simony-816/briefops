import YAML from "yaml";
import { memoryProposalSchema, type MemoryProposal, type MemoryProposalStatus } from "../schemas/memoryProposal.js";
import { BriefOpsError } from "./errors.js";
import { normalizeName, workspacePaths } from "./paths.js";
import { readProposalsOnce } from "./resumeReads.js";
import { listFilesBySuffix, readTextFile } from "./storage.js";
import { requireWorkspace } from "./workspace.js";

export type ListMemoryProposalFilters = {
  cwd?: string;
  status?: MemoryProposalStatus | string;
  project?: string;
  skill?: string;
};

// Shared by proposal management and read-only incident selection.
export async function listMemoryProposals(
  filters: ListMemoryProposalFilters = {}
): Promise<MemoryProposal[]> {
  const cwd = filters.cwd ?? process.cwd();
  await requireWorkspace(cwd);
  const project = filters.project ? normalizeName(filters.project) : undefined;
  const skill = filters.skill ? normalizeName(filters.skill) : undefined;
  const dir = workspacePaths(cwd).memoryProposals;
  const proposals = await readProposalsOnce(dir, async () => {
    const files = await listFilesBySuffix(dir, ".memory-proposal.yaml");
    const entries: MemoryProposal[] = [];
    for (let i = 0; i < files.length; i += 32) {
      entries.push(...await Promise.all(files.slice(i, i + 32).map(async filePath => {
        const result = memoryProposalSchema.safeParse(YAML.parse(await readTextFile(filePath)));
        if (!result.success) {
          throw new BriefOpsError("Invalid memory proposal " + filePath + ": " + result.error.message);
        }
        return result.data;
      })));
    }
    return entries;
  });
  return proposals
    .filter(proposal => !filters.status || proposal.status === filters.status)
    .filter(proposal => !project || proposal.project === project)
    .filter(proposal => !skill || proposal.skill === skill)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}
