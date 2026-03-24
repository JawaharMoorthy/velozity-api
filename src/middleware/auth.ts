import { Request, Response, NextFunction } from 'express'
import * as dotenv from 'dotenv'

dotenv.config()

export function internalKeyAuth(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const key = req.headers['x-internal-key'] as string

  if (!key || key !== process.env.INTERNAL_API_KEY) {
    return res.status(401).json({
      error: {
        code: 'UNAUTHORIZED',
        message: 'Invalid internal API key',
        details: null,
      },
    })
  }

  next()
}