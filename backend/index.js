require('dotenv').config();
const express = require("express");
const mongoose = require("mongoose");
const cors = require('cors');
const { userRouter } = require("./routes/user");
const app = express();
const connectDB=require('./db');
// Basic middleware
app.use(express.json());
app.use(cors()); 
app.use("/api", userRouter);

async function main() {
  try {
    console.log("Attempting to connect to MongoDB...");
    await connectDB();
    console.log("Connected to MongoDB");

    const port = process.env.PORT || 3000;
    app.listen(port, () => {
      console.log(`Server running on port ${port}`);
    });
  } catch (error) {
    console.error("Error starting server:", error);
    process.exit(1);
  }
}

main()
