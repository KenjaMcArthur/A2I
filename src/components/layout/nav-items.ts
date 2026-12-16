import {
  BarChart3,
  FileText,
  Home,
  LayoutDashboard,
  Network,
  Presentation,
  Settings,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { label: string; segment: string; icon: LucideIcon; milestone?: number };

/** Sections inside one acquisition workspace, in the order of the brief. */
export const ACQUISITION_SECTIONS: NavItem[] = [
  { label: "Acquisition Overview", segment: "", icon: LayoutDashboard },
  { label: "Documents", segment: "documents", icon: FileText, milestone: 1 },
  { label: "Business Analysis", segment: "analysis", icon: BarChart3, milestone: 3 },
  { label: "Integration", segment: "integration", icon: Network, milestone: 4 },
  { label: "Value Creation", segment: "value-creation", icon: TrendingUp, milestone: 5 },
  { label: "Presentation Studio", segment: "presentation", icon: Presentation, milestone: 2 },
];

export const PORTFOLIO_ITEM: NavItem = { label: "Portfolio Overview", segment: "/", icon: Home };
export const SETTINGS_ITEM: NavItem = { label: "Settings", segment: "/settings", icon: Settings };
