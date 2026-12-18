// Single place to choose the Claude model for every server-side API call.
// Override in Vercel with CLAUDE_MODEL (no code change needed when a model is retired).
export const CLAUDE_MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-5-5'
