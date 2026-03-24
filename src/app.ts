import express, { Request, Response, NextFunction } from 'express'
import * as dotenv from 'dotenv'
import { resolveTenant } from './middleware/tenant'
import { rateLimitMiddleware } from './middleware/rateLimiter'
import { recordResponseTime } from './routes/health'
import tenantRoutes from './routes/tenants'
import userRoutes from './routes/users'
import auditRoutes from './routes/audit'
import verifyRoutes from './routes/verify'
import healthRoutes from './routes/health'

dotenv.config()

const app = express()
app.use(express.json())

app.use((req: Request, res: Response, next: NextFunction) => {
  const start = Date.now()
  res.on('finish', () => {
    recordResponseTime(Date.now() - start)
  })
  next()
})

// Internal only routes - no tenant auth
app.use('/api', healthRoutes)
app.use('/api/audit/verify', verifyRoutes)

// Tenant protected routes
app.use('/api/tenants', tenantRoutes)
app.use('/api/users', resolveTenant, rateLimitMiddleware, userRoutes)
app.use('/api/audit', resolveTenant, rateLimitMiddleware, auditRoutes)

app.use((req: Request, res: Response) => {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: 'Route not found', details: null },
  })
})

app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  console.error(err.stack)
  res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Something went wrong', details: null },
  })
})

const PORT = process.env.PORT || 3000
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`)
})

export default app
