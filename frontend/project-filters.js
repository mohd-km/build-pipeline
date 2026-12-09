// Pure helpers for the Projects list, shared by the app and its tests.

export const statusFilters = ['', 'live', 'building', 'draft', 'pinned'];
export const sortOptions = [['latest', 'latest updated'], ['name', 'name a-z']];

// Ideas and specs are drafts, approved or building work is building,
// and a verified project is live.
export function projectStatus(project) {
  if (project.stage === 'Verified') return 'live';
  if (project.stage === 'Approved' || project.stage === 'Building') return 'building';
  return 'draft';
}

export function updatedAt(project) {
  return Math.max(project.updatedAt || 0, project.history?.at(-1)?.at || 0);
}

// Drafts appear only when the draft pill is selected. Archived projects stay
// hidden unless the person asks to see them.
export function filterProjects(projects, { status = '', query = '', sort = 'latest', showArchived = false } = {}) {
  const q = query.trim().toLowerCase();
  const list = projects.filter(project => {
    if (Boolean(project.archived) !== Boolean(showArchived)) return false;
    const current = projectStatus(project);
    if (status === 'draft') {
      if (current !== 'draft') return false;
    } else {
      if (current === 'draft') return false;
      if (status === 'pinned' && !project.pinned) return false;
      if (status && status !== 'pinned' && status !== current) return false;
    }
    return !q || `${project.name} ${project.idea}`.toLowerCase().includes(q);
  });
  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  list.sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    return sort === 'name' ? byName(a, b) : updatedAt(b) - updatedAt(a);
  });
  return list;
}

// Turns the first line of an idea into a short project name.
export function nameFromIdea(text) {
  const line = String(text || '').trim().split('\n')[0].replace(/^(i want to|let's|lets|build|make|create)\s+/i, '');
  const words = line.replace(/[^\p{L}\p{N}\s-]/gu, ' ').split(/\s+/).filter(Boolean).slice(0, 5).join(' ');
  const name = words || 'New project';
  return name.charAt(0).toUpperCase() + name.slice(1, 60);
}
