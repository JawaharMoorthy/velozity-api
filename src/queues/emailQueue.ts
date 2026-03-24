import { Queue, Worker } from 'bullmq'
import nodemailer from 'nodemailer'
import { getTemplate } from '../templates'
import { prisma } from '../lib/prisma'
import * as dotenv from 'dotenv'

dotenv.config()

const connection = {
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT || '6379'),
}

export const emailQueue = new Queue('emails', {
  connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 5000,
    },
    removeOnComplete: false,
    removeOnFail: false,
  },
})

export const deadLetterQueue = new Queue('emails-dlq', {
  connection,
})

export const emailWorker = new Worker(
  'emails',
  async (job) => {
    const { recipient, templateName, templateData, tenantId, emailLogId } =
      job.data

    const template = getTemplate(templateName, templateData)

    const testAccount = await nodemailer.createTestAccount()
    const transporter = nodemailer.createTransport({
      host: 'smtp.ethereal.email',
      port: 587,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass,
      },
    })

    const info = await transporter.sendMail({
      from: 'noreply@velozity.com',
      to: recipient,
      subject: template.subject,
      html: template.body,
    })

    const previewUrl = nodemailer.getTestMessageUrl(info) as string
    console.log(`Email sent! Preview URL: ${previewUrl}`)

    await prisma.emailLog.update({
      where: { id: emailLogId },
      data: {
        status: 'sent',
        previewUrl,
        attempts: job.attemptsMade + 1,
      },
    })

    return { previewUrl }
  },
  { connection }
)

emailWorker.on('failed', async (job, err) => {
  console.error(`Email job failed: ${err.message}`)

  if (job && job.attemptsMade >= 3) {
    await deadLetterQueue.add('dead-email', job.data)
    await prisma.emailLog.update({
      where: { id: job.data.emailLogId },
      data: {
        status: 'dead',
        attempts: job.attemptsMade,
      },
    })
  }
})

emailWorker.on('completed', (job) => {
  console.log(`Email job ${job.id} completed`)
})