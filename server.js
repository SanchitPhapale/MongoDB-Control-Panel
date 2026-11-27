require("dotenv").config();

const express = require("express");
const { MongoClient } = require("mongodb");
const path = require("path");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  console.error("Missing MONGODB_URI. Create a .env file based on .env.example.");
  process.exit(1);
}

const client = new MongoClient(MONGODB_URI, {
  serverSelectionTimeoutMS: 10000
});

app.use(express.static(path.join(__dirname, "public")));
app.use(express.json({ limit: "10kb" }));

function safeErrorMessage(error) {
  // Avoid returning credentials or the full connection string to the browser.
  if (error && error.code === 13) return "Access denied. Check the database user's permissions.";
  if (error && error.code === 18) return "Authentication failed. Check the database username and password.";
  if (error && error.name === "MongoServerSelectionError") {
    return "Could not reach MongoDB. Check the connection string, cluster status, and Atlas Network Access List.";
  }
  return "Request failed. Check the connection and database permissions.";
}

function validName(name) {
  return typeof name === "string" && name.length > 0 && name.length <= 120 &&
    !name.includes("\0");
}

app.get("/api/status", async (req, res) => {
  try {
    await client.db("admin").command({ ping: 1 });
    res.json({ connected: true });
  } catch (error) {
    res.status(502).json({ error: safeErrorMessage(error) });
  }
});

// List databases and their reported size statistics.
app.get("/api/databases", async (req, res) => {
  try {
    const admin = client.db("admin");
    const result = await admin.admin().listDatabases({ nameOnly: false });
    const databases = [];

    for (const item of result.databases || []) {
      let stats = {};
      try {
        stats = await client.db(item.name).command({ dbStats: 1 });
      } catch (_) {
        // Some users can list a database but cannot read its statistics.
      }

      databases.push({
        name: item.name,
        sizeOnDisk: Number(item.sizeOnDisk || 0),
        dataSize: Number(stats.dataSize || 0),
        storageSize: Number(stats.storageSize || 0),
        indexSize: Number(stats.indexSize || 0),
        collections: Number(stats.collections || 0),
        objects: Number(stats.objects || 0)
      });
    }

    res.json({ databases });
  } catch (error) {
    res.status(502).json({ error: safeErrorMessage(error) });
  }
});

// List collection names, counts and storage estimates for one database.
app.get("/api/db/:db/collections", async (req, res) => {
  const dbName = req.params.db;
  if (!validName(dbName)) return res.status(400).json({ error: "Invalid database name." });

  try {
    const db = client.db(dbName);
    const listed = await db.listCollections({}, { nameOnly: true }).toArray();
    const stats = [];

    for (const item of listed) {
      try {
        const collection = db.collection(item.name);
        const [count, collStats] = await Promise.all([
          collection.estimatedDocumentCount(),
          db.command({ collStats: item.name })
        ]);

        stats.push({
          name: item.name,
          documents: Number(count || 0),
          size: Number(collStats.size || 0),
          storageSize: Number(collStats.storageSize || 0),
          indexSize: Number(collStats.totalIndexSize || 0)
        });
      } catch (_) {
        stats.push({ name: item.name, documents: null, size: null, storageSize: null, indexSize: null });
      }
    }

    res.json({ database: dbName, collections: stats });
  } catch (error) {
    res.status(502).json({ error: safeErrorMessage(error) });
  }
});

// Read-only document browser. Limits each response to 50 documents.
app.get("/api/db/:db/collection/:collection/documents", async (req, res) => {
  const { db, collection } = req.params;
  if (!validName(db) || !validName(collection)) {
    return res.status(400).json({ error: "Invalid database or collection name." });
  }

  const requestedLimit = Number.parseInt(req.query.limit, 10) || 25;
  const limit = Math.max(1, Math.min(requestedLimit, 50));
  const requestedSkip = Number.parseInt(req.query.skip, 10) || 0;
  const skip = Math.max(0, Math.min(requestedSkip, 1000000));

  try {
    const docs = await client.db(db)
      .collection(collection)
      .find({})
      .skip(skip)
      .limit(limit)
      .toArray();

    res.json({ database: db, collection, skip, limit, documents: docs });
  } catch (error) {
    res.status(502).json({ error: safeErrorMessage(error) });
  }
});

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// app.listen(PORT, "127.0.0.1", () => {
//   console.log(`MongoDB dashboard running locally at http://127.0.0.1:${PORT}`);
//   console.log("Read-only interface. Keep your .env file private.");
// });


app.listen(PORT, "0.0.0.0", () => {
  console.log(`MongoDB dashboard running at http://localhost:${PORT}`);
  console.log(`Access from other devices using your computer's Wi-Fi IP.`);
  console.log("Read-only interface. Keep your .env file private.");
});


process.on("SIGINT", async () => {
  await client.close().catch(() => { });
  process.exit(0);
});
