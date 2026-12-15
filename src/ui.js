import {
  AudioLines,
  Coffee,
  Landmark,
  BookOpen,
  ShoppingBag,
  MapPin,
  X,
  Check,
  Plus,
  Minus,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  Navigation,
  LocateFixed,
  Maximize,
  Heart,
  Bookmark,
  Clock,
  CalendarDays,
  MessageCircle,
  ListFilter,
  SlidersHorizontal,
  Search,
  Sun,
  UsersRound,
  Music2,
  Moon,
  Volume1,
  Volume2,
  Bell,
  BellOff,
  Map,
  Layers,
  MapPinned,
  CircleHelp,
  Info,
  Armchair,
  Share,
  Send,
  Copy,
  ExternalLink,
  ArrowLeft,
  ArrowRight,
  Star,
  Leaf,
  Wind,
  Smile,
  Lightbulb,
  Accessibility,
  Headphones,
  Cat,
  VolumeX,
  Settings2,
  School,
  TrainFront,
  Building2,
  Utensils,
  Croissant,
  Phone,
  Archive,
  Trash2,
  Pencil,
  Ellipsis,
  Contrast,
  CircleCheck,
  Sparkles,
  Eye,
  LibraryBig,
  LayoutGrid,
  Image,
  MessageSquare,
  RotateCcw,
  ZoomIn,
  GalleryHorizontal,
  Footprints,
  Trees,
  CirclePlus,
  UserRound,
  Smartphone,
  ShieldCheck,
  Compass,
} from 'lucide'
const icons = {
  AudioLines,
  Coffee,
  Landmark,
  BookOpen,
  ShoppingBag,
  MapPin,
  X,
  Check,
  Plus,
  Minus,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  Navigation,
  LocateFixed,
  Maximize,
  Heart,
  Bookmark,
  Clock,
  CalendarDays,
  MessageCircle,
  ListFilter,
  SlidersHorizontal,
  Search,
  Sun,
  UsersRound,
  Music2,
  Moon,
  Volume1,
  Volume2,
  Bell,
  BellOff,
  Map,
  Layers,
  MapPinned,
  CircleHelp,
  Info,
  Armchair,
  Share,
  Send,
  Copy,
  ExternalLink,
  ArrowLeft,
  ArrowRight,
  Star,
  Leaf,
  Wind,
  Smile,
  Lightbulb,
  Accessibility,
  Headphones,
  Cat,
  VolumeX,
  Settings2,
  School,
  TrainFront,
  Building2,
  Utensils,
  Croissant,
  Phone,
  Archive,
  Trash2,
  Pencil,
  Ellipsis,
  Contrast,
  CircleCheck,
  Sparkles,
  Eye,
  LibraryBig,
  LayoutGrid,
  Image,
  MessageSquare,
  RotateCcw,
  ZoomIn,
  GalleryHorizontal,
  Footprints,
  Trees,
  CirclePlus,
  UserRound,
  Smartphone,
  ShieldCheck,
  Compass,
}
export function ic(i, s = 20) {
  return (
    '<svg class="icon" aria-hidden="true" width="' +
    s +
    '" height="' +
    s +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">' +
    (icons[i] || icons.MapPin)
      .map(
        ([k, a]) =>
          '<' +
          k +
          ' ' +
          Object.entries(a)
            .map(([k, v]) => k + '="' + v + '"')
            .join(' ') +
          '/>',
      )
      .join('') +
    '</svg>'
  )
}
export function esc(s = '') {
  return String(s ?? '').replace(
    /[<>"'&]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
}
export const catnames = ['Все места', 'Кафе', 'Музеи', 'Библиотеки', 'Магазины', 'Другие']
export const caticons = ['LayoutGrid', 'Coffee', 'Landmark', 'BookOpen', 'ShoppingBag', 'MapPin']
export function cat(p) {
  if (/Кофейня|Котокафе|Кафе|Пекарня|Пиццерия|Ресторан|Кондитерская/.test(p.kind)) return 1
  if (p.source || /Музей|Выставка|Галерея|Культурный центр|Дом культуры/.test(p.kind)) return 2
  if (/Библиотека|Книжный/.test(p.kind)) return 3
  if (/Магазин|Торговый|Супермаркет/.test(p.kind)) return 4
  return 5
}
export function symbol(p) {
  return (
    {
      koto: 'Cat',
      remy: 'Utensils',
      frank: 'Utensils',
      bun: 'Croissant',
      school: 'School',
      lado: 'TrainFront',
      arbat: 'Footprints',
      ges2: 'Building2',
      garage: 'GalleryHorizontal',
      zotov: 'Building2',
    }[p.id] || (/Парк|Сквер/.test(p.kind) ? 'Trees' : caticons[cat(p)])
  )
}
export const noiseNames = ['Тихо', 'Умеренно', 'Громко', 'По зонам', 'Нет данных']
export const cityTZ = {
  Берлин: 'Europe/Berlin',
  Томск: 'Asia/Tomsk',
  Ижевск: 'Europe/Samara',
  Пермь: 'Asia/Yekaterinburg',
  Екатеринбург: 'Asia/Yekaterinburg',
}
export const question = 'Помогла ли тебе эта информация принять решение о посещении места?'
export const answers = ['Да, ожидания совпали с реальностью', 'Нет, информации недостаточно']
export function wave(size = 20) {
  return (
    '<svg width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2.1"><path d="M3 10v4m4.5-8v12M12 3v18m4.5-14v10M21 10v4"/></svg>'
  )
}
