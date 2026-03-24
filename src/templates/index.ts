interface Template {
  subject: string
  body: string
}

const templates: Record<string, (data: any) => Template> = {
  USER_INVITED: (d) => ({
    subject: `You have been invited to ${d.tenantName}`,
    body: `
      <h2>Welcome to ${d.tenantName}</h2>
      <p>You have been invited to join ${d.tenantName} as a ${d.role}.</p>
      <p>Your email: ${d.email}</p>
    `,
  }),
  API_KEY_ROTATED: (d) => ({
    subject: 'Your API key has been rotated',
    body: `
      <h2>API Key Rotated</h2>
      <p>Your API key was rotated at ${d.rotatedAt}.</p>
      <p>Your old key will remain valid for 15 minutes.</p>
      <p>Please update your applications with the new key.</p>
    `,
  }),
  RATE_LIMIT_WARNING: (d) => ({
    subject: 'Warning: Rate limit 80% reached',
    body: `
      <h2>Rate Limit Warning</h2>
      <p>You have used ${d.current} of ${d.limit} requests this minute.</p>
      <p>You are at 80% of your rate limit.</p>
      <p>Please reduce your request rate to avoid being blocked.</p>
    `,
  }),
}

export function getTemplate(name: string, data: any): Template {
  const templateFn = templates[name]
  if (!templateFn) {
    throw new Error(`Template ${name} not found`)
  }
  return templateFn(data)
}

