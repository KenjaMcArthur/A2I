import {
  BarChart3,
  FileText,
  Home,
  LayoutDashboard,
  Network,
  Presentation,
  Settings,
  ScrollText,
  HeartHandshake,
  Users,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { label: string; segment: string; icon: LucideIcon; milestone?: number; /** Shown only to people who may open the People page (D-32). */ peopleOnly?: boolean };

/** Sections inside one acquisition workspace, in the order of the brief. */
export const ACQUISITION_SECTIONS: NavItem[] = [
  { label: "Acquisition Overview", segment: "", icon: LayoutDashboard },
  { label: "Documents", segment: "documents", icon: FileText },
  { label: "Business Analysis", segment: "analysis", icon: BarChart3 },
  { label: "Integration", segment: "integration", icon: Network },
  { label: "People", segment: "people", icon: HeartHandshake, peopleOnly: true },
  { label: "Value Creation", segment: "value-creation", icon: TrendingUp },
  { label: "Presentation Studio", segment: "presentation", icon: Presentation },
  { label: "Team", segment: "team", icon: Users },
  { label: "Decision register", segment: "decisions", icon: ScrollText },
];

export const PORTFOLIO_ITEM: NavItem = { label: "Portfolio Overview", segment: "/", icon: Home };
export const SETTINGS_ITEM: NavItem = { label: "Settings", segment: "/settings", icon: Settings };
