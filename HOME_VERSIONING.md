# Homepage Versioning System

This document explains how to switch between homepage versions.

## Overview

The homepage has been versioned to allow safe A/B testing and instant rollback:

- **HomeLegacy** (`src/pages/HomeLegacy.tsx`): Original homepage with tool-based navigation
- **HomeV2** (`src/pages/HomeV2.tsx`): New decision-based homepage with 5 primary questions

## Switching Versions

### Current Default
The default version is set in `src/layouts/AppShell.tsx`:

```typescript
const HOME_VARIANT: 'v1' | 'v2' | 'legacy' = 'v2'
```

### To Revert to Legacy

1. Open `src/layouts/AppShell.tsx`
2. Change line 15:
   ```typescript
   const HOME_VARIANT: 'v1' | 'v2' | 'legacy' = 'v1'  // or 'legacy'
   ```
3. Save and the app will immediately use the legacy homepage

### To Use V2 (New Design)

1. Open `src/layouts/AppShell.tsx`
2. Ensure line 15 is:
   ```typescript
   const HOME_VARIANT: 'v1' | 'v2' | 'legacy' = 'v2'
   ```

## Files

- `src/pages/Home.tsx` - Wrapper (currently defaults to V2)
- `src/pages/HomeLegacy.tsx` - Original homepage (unchanged)
- `src/pages/HomeV2.tsx` - New decision-based homepage
- `src/layouts/AppShell.tsx` - Contains the feature flag logic

## Safety

- **HomeLegacy.tsx is never modified** - it's a complete copy of the original
- Switching versions requires only changing one line in AppShell.tsx
- No data loss or breaking changes when switching

## Future: Environment Variable Support

To use environment variables instead of hardcoded values:

1. Create a `.env` file in the project root
2. Add: `VITE_HOME_VARIANT=v2` (or `v1`/`legacy`)
3. Update AppShell.tsx to read from `import.meta.env.VITE_HOME_VARIANT`

