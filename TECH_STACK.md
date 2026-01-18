# BlitzResearch Frontend - Tech Stack Documentation

## Overview
BlitzResearch is a modern React-based web application for analyzing public data from YouTube, Play Store, and Google Maps. The frontend is built as a Single Page Application (SPA) with a focus on data visualization, report generation, and user intelligence workflows.

---

## Core Framework & Language

### **React 18.2.0**
- Modern React with hooks-based architecture
- Functional components throughout
- React Context API for state management (AuthContext)
- React Router for client-side navigation (implied from structure)

### **TypeScript 5.2.2**
- Full TypeScript implementation for type safety
- Strict mode enabled (`strict: true`)
- Path aliases configured (`@/*` → `./src/*`)
- ES2020 target with ESNext modules
- JSX transform: `react-jsx`

---

## Build Tools & Development

### **Vite 5.0.8**
- Fast build tool and dev server
- HMR (Hot Module Replacement) for instant updates
- Plugin: `@vitejs/plugin-react` for React support
- Path resolution configured for `@/` imports

### **ESLint 8.55.0**
- TypeScript ESLint parser and plugin
- React hooks linting rules
- React refresh plugin
- Zero warnings policy (`--max-warnings 0`)

### **Vitest 4.0.17**
- Unit testing framework (Vite-native)
- Testing Library for React components
- jsdom for DOM simulation

---

## Styling & UI

### **Tailwind CSS 3.4.0**
- Utility-first CSS framework
- Custom configuration with animations (`tailwindcss-animate`)
- PostCSS with Autoprefixer for vendor prefixes
- Responsive design throughout

### **UI Component Libraries**
- **Lucide React 0.309.0**: Icon library (replaces Feather Icons)
- **Class Variance Authority 0.7.0**: Component variant management
- **clsx & tailwind-merge**: Conditional class utilities
- Custom UI components in `src/components/ui/`:
  - Button
  - Input
  - (shadcn/ui style components)

---

## Data Visualization & Maps

### **Leaflet 1.9.4 + React-Leaflet 4.2.1**
- Interactive map rendering for Google Maps Market Mapper
- Custom `GoogleMapsAnalytics` component
- Marker, heatmap, and rectangle overlays
- White space zone labeling

### **Markdown Processing**
- **marked 17.0.1**: Markdown to HTML conversion for reports
- **react-markdown 10.1.0**: React component for markdown rendering
- **remark-gfm 4.0.1**: GitHub Flavored Markdown support

---

## State Management & Architecture

### **React Context API**
- `AuthContext`: Manages authentication tokens, credits, and API key status
- Global state for user session and credits balance
- No external state management library (Redux, Zustand, etc.)

### **Component Architecture**
- **Layout Components**: `AppShell`, `MainLayout`
- **Page Components**: Organized by feature (playstore, youtube, googlemaps)
- **Shared Components**: `Sidebar`, `TopBar`, `ReportPreview`, `GoogleMapsAnalytics`
- **Utility Libraries**: `api.ts`, `credits.ts`, `previewUtils.ts`, `utils.ts`

---

## Backend Integration

### **API Architecture**
- RESTful API communication
- Backend URL: Replit-hosted Flask/Python backend
- Base URL configured via environment variable: `VITE_API_BASE_URL`
- Default fallback: `https://blitz-research-hosting.replit.app`
- All API calls use `${BASE_URL}` constant from `src/lib/api.ts`

### **API Endpoints Used**
1. **Authentication & User Management**
   - Token verification
   - Credits management
   - API key storage (Google Maps, YouTube)

2. **Play Store Intelligence**
   - `/playstore-extract`: Extract reviews (FREE)
   - `/playstore-single`: Generate reports (QUICK/STANDARD/DEEP)
   - `/playstore-compare`: Multi-app comparison (DEEP)

3. **YouTube Intelligence**
   - `/youtube-trend-spotter-data`: Extract trend data (FREE)
   - `/youtube-trend-spotter`: Generate trend report (QUICK)
   - `/youtube-pain-point-miner-data`: Extract comments (FREE)
   - `/youtube-pain-point-miner`: Generate pain point report (DEEP)
   - `/youtube-content-dna-data`: Extract channel data (FREE)
   - `/youtube-content-dna`: Generate content DNA report (STANDARD/DEEP)

4. **Google Maps Intelligence**
   - `/google-maps-market-mapper-data`: Extract places (FREE)
   - `/google-maps-market-mapper-report`: Generate market report (DEEP)

5. **API Key Management**
   - `/me/api-keys`: Get API key status
   - `/me/api-keys/google-maps`: Save/update Google API key
   - `/me/api-keys/youtube`: Save/update YouTube API key

### **Credit System**
- Volume-based credit tiers: QUICK (10), STANDARD (15), DEEP (20)
- Data size buckets: SMALL, LARGE (+10 credits), EXCEEDED (blocked)
- Thresholds:
  - Reviews/Comments: SMALL ≤ 1,000; LARGE 1,001-2,000; EXCEEDED > 2,000
  - Places: SMALL ≤ 500; LARGE 501-2,000; EXCEEDED > 2,000

---

## Key Features & Patterns

### **Report Preview System**
- Reusable `ReportPreview` component with locked sections
- Preview generation utilities (`previewUtils.ts`)
- Tool-specific configurations (`reportPreviewConfigs.tsx`)
- Accordion-style sections with partial visibility and blur effects

### **Feature Flagging**
- Environment-based feature flags for homepage variants
- `NEXT_PUBLIC_HOME_VARIANT`: `v1` | `v2` (default: `v2`)
- `NEXT_PUBLIC_HOME_V2_VARIANT`: `v2_cards` | `v2_palette` | `v2_preview` (default: `v2_preview`)

### **Navigation Context**
- Deep linking with pre-filled inputs
- Guided Setup flow from homepage decisions
- Context preservation across tool navigation

### **API Key Management**
- Secure storage (backend-side)
- Masked display in UI
- Auto-fill from saved keys
- Settings page for key management

---

## Project Structure

```
src/
├── components/          # Reusable UI components
│   ├── ui/             # Base UI components (Button, Input)
│   ├── ReportPreview.tsx
│   ├── Sidebar.tsx
│   ├── TopBar.tsx
│   └── GoogleMapsAnalytics.tsx
├── contexts/            # React Context providers
│   └── AuthContext.tsx
├── layouts/             # Layout components
│   ├── AppShell.tsx
│   └── MainLayout.tsx
├── lib/                 # Utility functions and configs
│   ├── api.ts           # API client functions
│   ├── credits.ts       # Credit calculation logic
│   ├── previewUtils.ts  # Preview data generation
│   ├── reportPreviewConfigs.tsx
│   └── utils.ts        # General utilities
├── pages/               # Page components
│   ├── playstore/      # Play Store tools
│   ├── youtube/        # YouTube tools
│   ├── googlemaps/     # Google Maps tools
│   ├── Home*.tsx       # Homepage variants
│   ├── Login.tsx
│   └── Settings.tsx
└── styles/
    └── globals.css     # Global styles
```

---

## Development Workflow

### **Scripts**
- `npm run dev`: Start Vite dev server
- `npm run build`: TypeScript compilation + Vite production build
- `npm run lint`: Run ESLint
- `npm run preview`: Preview production build

### **Code Quality**
- TypeScript strict mode
- ESLint with zero warnings policy
- React hooks exhaustive deps checking
- Unused variables/parameters detection

---

## Dependencies Summary

### **Production Dependencies**
- React ecosystem (react, react-dom)
- UI libraries (lucide-react, class-variance-authority)
- Styling utilities (clsx, tailwind-merge)
- Maps (leaflet, react-leaflet)
- Markdown (marked, react-markdown, remark-gfm)

### **Development Dependencies**
- Build tools (vite, typescript, @vitejs/plugin-react)
- Linting (eslint, @typescript-eslint/*)
- Testing (vitest, @testing-library/*)
- CSS processing (tailwindcss, postcss, autoprefixer)

---

## Browser Support
- Modern browsers with ES2020 support
- DOM APIs for map rendering (Leaflet)
- Fetch API for HTTP requests
- CSS Grid and Flexbox (Tailwind)

---

## Security Considerations
- API keys stored server-side (not in localStorage)
- Token-based authentication
- Masked API key display in UI
- Sandboxed iframes for report rendering
- CORS handling via backend

---

## Performance Optimizations
- Vite's fast HMR and build
- Code splitting via Vite
- Lazy loading potential (React.lazy if implemented)
- Efficient re-renders with React Context
- Optimized bundle size with tree-shaking

---

## Notes
- No backend code in this repository (separate Python/Flask backend)
- Environment variables for feature flags and API URLs
- Report generation uses markdown → HTML conversion
- Credit system is volume-based with hard limits
- Multiple homepage variants for A/B testing

---

**Last Updated**: Based on current codebase analysis
**Version**: 0.0.0 (development)

