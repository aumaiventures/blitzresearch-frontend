# Quick Start Guide

## Prerequisites

You need Node.js installed. If you don't have it:

### Install Node.js (macOS)

**Option 1: Using Homebrew (Recommended)**
```bash
brew install node
```

**Option 2: Download from official website**
Visit https://nodejs.org/ and download the LTS version for macOS.

**Option 3: Using nvm (Node Version Manager)**
```bash
# Install nvm first
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.0/install.sh | bash

# Then install Node.js
nvm install --lts
nvm use --lts
```

## Running the App

Once Node.js is installed:

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Start the development server:**
   ```bash
   npm run dev
   ```

3. **Open your browser:**
   The terminal will show a URL (usually `http://localhost:5173`). Open it in your browser to see the app!

## Available Commands

- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm run preview` - Preview production build
- `npm run lint` - Run ESLint

## Troubleshooting

If you get errors:
- Make sure Node.js version is 18 or higher: `node --version`
- Delete `node_modules` and `package-lock.json`, then run `npm install` again
- Check that all files are saved correctly





