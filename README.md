# Class Mitra Frontend

Expo / React Native client for Class Mitra. See the repository-root README for the full app overview and monorepo workflow.

## Run locally

Requirements: Node.js 22.13.x or 24.3+, npm, and Expo Go or a simulator.

From the monorepo root:

```bash
npm install
npm run start --workspace frontend
```

When this folder is in its own repository, run `npm install` and `npm start` from the repository root instead.

Set `EXPO_PUBLIC_API_URL` to the deployed HTTPS API URL for production builds. Never put MongoDB credentials in frontend environment variables. Local Expo environment files such as `.env.local` are ignored by Git.

Run `npm run lint` and `npm run typecheck` from this folder. For production builds, configure EAS and run its commands from this frontend project.

See [`docs/wireframes.md`](./docs/wireframes.md) for the mobile screen wireframes.
