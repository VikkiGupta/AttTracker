const mongoose = require('mongoose');

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(`mongodb+srv://gvikki480_db_user:zQn9o0XEcZQdNqLe@cluster0.z5hcrly.mongodb.net/AttTracker`)
    console.log(`MongoDB Connected:`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

module.exports = connectDB;