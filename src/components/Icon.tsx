import {
  Aperture, ArrowLeftRight, ArrowUpRight, Bot, Check, ChevronDown, ChevronRight, Clapperboard,
  Clock3, Copy, Cpu, Download, Eraser, FastForward, Film, FolderOpen, GalleryHorizontalEnd, Gauge, HardDrive,
  Image as ImageIcon, ImagePlus, Images, Info, Layers3, LayoutGrid, Library, LoaderCircle, Maximize2,
  Menu, MonitorPlay, MoreHorizontal, Play, Plus, RefreshCw, RotateCcw, ScanSearch, Search, Settings2,
  SlidersHorizontal, Sparkles, Square, Terminal, Trash2, TriangleAlert, Type, Upload,
  WandSparkles, X, Zap, CircleStop, LogOut
} from "lucide-react";
import type { LucideProps } from "lucide-react";

const icons: Record<string, React.ComponentType<LucideProps>> = {
  Aperture, ArrowLeftRight, ArrowUpRight, Bot, Check, ChevronDown, ChevronRight, Clapperboard,
  Clock3, Copy, Cpu, Download, Eraser, FastForward, Film, FolderOpen, GalleryHorizontalEnd, Gauge, HardDrive,
  ImageIcon, ImagePlus, Images, Info, Layers3, LayoutGrid, Library, LoaderCircle, Maximize2,
  Menu, MonitorPlay, MoreHorizontal, Play, Plus, RefreshCw, RotateCcw, ScanSearch, Search, Settings2,
  SlidersHorizontal, Sparkles, Square, Terminal, Trash2, TriangleAlert, Type, Upload,
  WandSparkles, X, Zap, CircleStop, LogOut, SquareStop: CircleStop
};

export function Icon({ name, ...props }: { name: string } & LucideProps) {
  const Component = icons[name] || ImageIcon;
  return <Component {...props} />;
}
