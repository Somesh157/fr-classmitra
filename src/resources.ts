export const RESOURCE_CATEGORIES = [
  { id: 'books', label: 'Books', icon: '📚' },
  { id: 'solutions', label: 'Solutions', icon: '💡' },
  { id: 'notes', label: 'Notes', icon: '📖' },
  { id: 'questions', label: 'Important Questions', icon: '⭐' },
  { id: 'mcq', label: 'Important MCQs', icon: '🧑‍🏫' },
  { id: 'cbse-papers', label: 'Other Question Papers', icon: '🛩️' },
  { id: 'cbse-papers-quarterly', label: 'Quarterly Exam Papers', icon: '🛩️' },
  { id: 'cbse-papers-half-yearly', label: 'Half-yearly Exam Papers', icon: '🛩️' },
  { id: 'cbse-papers-pre-board', label: 'Pre-board Exam Papers', icon: '🛩️' },
  { id: 'cbse-papers-final', label: 'Final Exam Papers', icon: '🛩️' },
] as const;

export type ResourceCategoryId = (typeof RESOURCE_CATEGORIES)[number]['id'];

export type SharedResource = {
  id: string;
  category: ResourceCategoryId;
  name: string;
  size: number;
  mimeType: string;
  uploadedAt: string;
};
