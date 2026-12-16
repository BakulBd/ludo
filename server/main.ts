import { service } from './service.ts'
const {
  PORT = '3000',
  ORIGIN = 'http://localhost:5173',
  DB_PATH = 'data/orbit.sqlite',
  RETENTION_MINUTES = '15',
  TRUST_PROXY,
} = process.env
if (!Number.isFinite(+RETENTION_MINUTES) || +RETENTION_MINUTES < 1 || +RETENTION_MINUTES > 30000)
  throw Error('Invalid retention')
const app = service(DB_PATH, new URL(ORIGIN).origin, +RETENTION_MINUTES * 60000, TRUST_PROXY === '1')
app.http.listen(+PORT, () => console.log('Orbit Ludo listening on', PORT))
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => void app.close())
