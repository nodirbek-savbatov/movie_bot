module.exports = {
  datasources: {
    db: {
      url: process.env.DATABASE_URL || 'postgresql://user:password@localhost:5432/moviebot',
    },
  },
};
