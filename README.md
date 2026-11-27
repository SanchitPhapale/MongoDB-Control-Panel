# MongoDB Read-only Data Console

A local web dashboard for a MongoDB database you own or are explicitly authorized to inspect.

## Features
- Connects using a server-side MongoDB connection string (`.env`)
- Lists databases and collections visible to the configured database user
- Displays MongoDB-reported database data size, storage size, index size, and document counts
- Storage donut chart and per-database size bars
- User-entered storage limit with used/remaining estimates
- Read-only, paginated document browsing (up to 50 documents per request)
- No insert, update, delete, or account-management endpoints

## Requirements
- Node.js 18 or newer
- A MongoDB connection string
- Database user permissions and network access appropriate for your own/authorized database

## Setup
1. Extract the ZIP.
2. Open the folder in VS Code.
3. Open a terminal in this folder and run:

   ```bash
   npm install
   ```

4. Copy `.env.example` to `.env`.
5. Edit `.env` and set `MONGODB_URI` to your connection string.
6. Run:

   ```bash
   npm start
   ```

7. Open `http://127.0.0.1:3000`.

## Security notes
- Keep `.env` private. Never commit it or share it.
- This app binds to `127.0.0.1` so it is only accessible from your own computer by default.
- Use a database user with read-only permissions.
- The dashboard does not show MongoDB Atlas account email, password, billing details, or other account-profile information.
- Storage remaining is calculated against the limit you enter. It is not a detected Atlas plan quota.
- MongoDB reported `storageSize`/`dataSize` are not necessarily the same as a cluster's total disk capacity or Atlas billing usage.
