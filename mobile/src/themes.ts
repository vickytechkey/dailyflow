export interface ThemePalette {
  id: number;
  name: string;
  mode: 'light' | 'dark';
  bg: string;
  surface: string;
  surface2: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  green: string;
  amber: string;
  red: string;
}

export const THEMES: ThemePalette[] = [
  { id: 1, name: '1. Calm Linen', mode: 'light', bg: '#F7F5F2', surface: '#FFFFFF', surface2: '#EFECE6', border: '#DFD9CE', text: '#1F2937', muted: '#6B7280', accent: '#3B5BDB', green: '#12B886', amber: '#D97706', red: '#DC2626' },
  { id: 2, name: '2. Sage Morning', mode: 'light', bg: '#F4F7F4', surface: '#FFFFFF', surface2: '#E6EFE7', border: '#D1E0D4', text: '#1B2A22', muted: '#526A5B', accent: '#2F6F4E', green: '#40916C', amber: '#D97706', red: '#DC2626' },
  { id: 3, name: '3. Nordic Sky', mode: 'light', bg: '#F3F6FA', surface: '#FFFFFF', surface2: '#E5ECF5', border: '#CBD5E1', text: '#0F172A', muted: '#64748B', accent: '#2563EB', green: '#0D9488', amber: '#D97706', red: '#DC2626' },
  { id: 4, name: '4. Warm Paper', mode: 'light', bg: '#FBF8F3', surface: '#FFFFFF', surface2: '#F2ECE2', border: '#E4DACB', text: '#292524', muted: '#78716C', accent: '#C2410C', green: '#15803D', amber: '#D97706', red: '#DC2626' },
  { id: 5, name: '5. Lavender Mist', mode: 'light', bg: '#F6F4FA', surface: '#FFFFFF', surface2: '#ECE8F5', border: '#D8D0EB', text: '#1E1B4B', muted: '#6B6889', accent: '#6D28D9', green: '#10B981', amber: '#D97706', red: '#DC2626' },
  { id: 6, name: '6. Ocean Breeze', mode: 'light', bg: '#F0F8FA', surface: '#FFFFFF', surface2: '#E0F0F5', border: '#C2DCE6', text: '#0C2233', muted: '#4F6E82', accent: '#0369A1', green: '#059669', amber: '#D97706', red: '#DC2626' },
  { id: 7, name: '7. Minimal Slate', mode: 'light', bg: '#F8FAFC', surface: '#FFFFFF', surface2: '#EEF2F6', border: '#D9E0E8', text: '#0F172A', muted: '#64748B', accent: '#334155', green: '#16A34A', amber: '#D97706', red: '#DC2626' },
  { id: 8, name: '8. Honey & Espresso', mode: 'light', bg: '#FAF6F0', surface: '#FFFFFF', surface2: '#F1E8DB', border: '#E1D3BE', text: '#2C2118', muted: '#7A6756', accent: '#B45309', green: '#15803D', amber: '#D97706', red: '#DC2626' },
  { id: 9, name: '9. Matcha Studio', mode: 'light', bg: '#F5F7F0', surface: '#FFFFFF', surface2: '#E9EFE0', border: '#D4DEC4', text: '#1F2418', muted: '#626B53', accent: '#4D7C0F', green: '#0F766E', amber: '#D97706', red: '#DC2626' },
  { id: 10, name: '10. Rose Quartz', mode: 'light', bg: '#FBF5F6', surface: '#FFFFFF', surface2: '#F3E6E9', border: '#E6CFD5', text: '#2A1A22', muted: '#7A5F6B', accent: '#BE185D', green: '#0D9488', amber: '#D97706', red: '#DC2626' },
  { id: 11, name: '11. Midnight Indigo', mode: 'dark', bg: '#0F1117', surface: '#1E2230', surface2: '#262B3D', border: '#2E3449', text: '#F3F4F6', muted: '#9CA3AF', accent: '#6366F1', green: '#10B981', amber: '#F59E0B', red: '#EF4444' },
  { id: 12, name: '12. Obsidian Emerald', mode: 'dark', bg: '#0C1210', surface: '#16201C', surface2: '#1E2C27', border: '#273832', text: '#ECFDF5', muted: '#8CA89C', accent: '#10B981', green: '#34D399', amber: '#F59E0B', red: '#EF4444' },
  { id: 13, name: '13. Slate & Amber', mode: 'dark', bg: '#111318', surface: '#1C1F27', surface2: '#252935', border: '#313645', text: '#F8FAFC', muted: '#94A3B8', accent: '#F59E0B', green: '#22C55E', amber: '#F59E0B', red: '#EF4444' },
  { id: 14, name: '14. Abyssal Teal', mode: 'dark', bg: '#0B1418', surface: '#132329', surface2: '#1B3038', border: '#24404A', text: '#F0FDFA', muted: '#89A9B3', accent: '#14B8A6', green: '#2DD4BF', amber: '#F59E0B', red: '#EF4444' },
  { id: 15, name: '15. Carbon Minimal', mode: 'dark', bg: '#121212', surface: '#1E1E1E', surface2: '#292929', border: '#353535', text: '#F4F4F5', muted: '#A1A1AA', accent: '#3B82F6', green: '#22C55E', amber: '#F59E0B', red: '#EF4444' },
  { id: 16, name: '16. Twilight Plum', mode: 'dark', bg: '#13101B', surface: '#211B2E', surface2: '#2C243D', border: '#3A3050', text: '#F5F3FF', muted: '#A39BB8', accent: '#A78BFA', green: '#34D399', amber: '#F59E0B', red: '#EF4444' },
  { id: 17, name: '17. Deep Espresso', mode: 'dark', bg: '#171310', surface: '#251F1A', surface2: '#312922', border: '#40362D', text: '#FAF5F0', muted: '#AD9E91', accent: '#EA580C', green: '#22C55E', amber: '#F59E0B', red: '#EF4444' },
  { id: 18, name: '18. Storm Blue', mode: 'dark', bg: '#0D1520', surface: '#162233', surface2: '#1E2E44', border: '#2A3F5C', text: '#F0F9FF', muted: '#8EA7C2', accent: '#38BDF8', green: '#10B981', amber: '#F59E0B', red: '#EF4444' },
  { id: 19, name: '19. Forest Night', mode: 'dark', bg: '#0E1411', surface: '#18231D', surface2: '#213028', border: '#2C3F35', text: '#F7FEE7', muted: '#95AA9E', accent: '#84CC16', green: '#22C55E', amber: '#F59E0B', red: '#EF4444' },
  { id: 20, name: '20. Graphite Rose', mode: 'dark', bg: '#141115', surface: '#221C24', surface2: '#2E2631', border: '#3D3241', text: '#FFF1F2', muted: '#AD9BAE', accent: '#F43F5E', green: '#10B981', amber: '#F59E0B', red: '#EF4444' },
];

export const WALLPAPERS = [
  { id: 'none', name: 'None', tint: 'transparent' },
  { id: 'aurora', name: 'Aurora', tint: '#312E81' },
  { id: 'dawn', name: 'Dawn', tint: '#7C2D12' },
  { id: 'ocean', name: 'Ocean', tint: '#0C4A6E' },
  { id: 'forest', name: 'Forest', tint: '#14532D' },
  { id: 'plum', name: 'Plum', tint: '#4C1D95' },
];
