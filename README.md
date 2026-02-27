# BlitzResearch Frontend

A modern React application built with Vite, TypeScript, TailwindCSS, and shadcn/ui.

## Tech Stack

- **Vite** - Fast build tool and dev server
- **React 18** - UI library
- **TypeScript** - Type safety
- **TailwindCSS** - Utility-first CSS framework
- **shadcn/ui** - High-quality component library

## Project Structure

```
src/
├── components/     # Reusable UI components
│   └── ui/        # shadcn/ui components
├── layouts/       # Layout components
├── lib/           # Utility functions and helpers
├── pages/         # Page components
└── styles/        # Global styles and CSS
```

## Getting Started

### Prerequisites

- Node.js 18+ and npm (or yarn/pnpm)

### Installation

1. Install dependencies:
```bash
npm install
```

2. Start the development server:
```bash
npm run dev
```

3. Build for production:
```bash
npm run build
```

## Dark Theme

The app uses a global dark theme by default. The theme is configured in `src/styles/globals.css` using CSS variables that work seamlessly with TailwindCSS and shadcn/ui components.

## Adding shadcn/ui Components

To add new shadcn/ui components, you can use the CLI (if installed globally):
```bash
npx shadcn-ui@latest add [component-name]
```

Or manually add components to `src/components/ui/` following the shadcn/ui patterns.

## Path Aliases

The project uses path aliases for cleaner imports:
- `@/components` → `src/components`
- `@/lib` → `src/lib`
- `@/layouts` → `src/layouts`
- `@/pages` → `src/pages`

Configured in `tsconfig.json` and `vite.config.ts`.





