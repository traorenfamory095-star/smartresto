import 'dotenv/config'

export const config = {
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/smartresto',
  port: Number(process.env.API_PORT) || 3001,
  origineFront: process.env.FRONT_ORIGIN || 'http://localhost:3000',
  secretJwt: process.env.JWT_SECRET || ''
}
