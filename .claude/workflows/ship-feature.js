export const meta = {
  name: 'ship-feature',
  description: 'Ship one Borderline Curious feature: geo-builder builds it, code-reviewer reviews, builder fixes, qa-tester play-tests, builder polishes',
  whenToUse: 'Adding or reworking a quiz mode, screen or mechanic. args: { feature: "what to build (spec)", files: ["js/quizzes/x.js", "css/modes/x.css"], builder: "geo-builder" | "ui-designer", fixMinor: true }',
  phases: [
    { title: 'Build', detail: 'geo-builder (opus) implements to spec and self-verifies' },
    { title: 'Review', detail: 'code-reviewer (opus) hunts real bugs' },
    { title: 'Fix', detail: 'builder resolves review findings' },
    { title: 'QA', detail: 'qa-tester (sonnet) play-tests headlessly' },
    { title: 'Polish', detail: 'builder fixes reproduced QA bugs' },
  ],
}

const FINDINGS = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          severity: { type: 'string', enum: ['critical', 'major', 'minor'] },
          file: { type: 'string' },
          line: { type: 'number' },
          problem: { type: 'string' },
          scenario: { type: 'string' },
          fix: { type: 'string' },
        },
        required: ['severity', 'file', 'problem', 'fix'],
      },
    },
  },
  required: ['summary', 'findings'],
}

const QA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    passed: { type: 'array', items: { type: 'string' } },
    bugs: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          severity: { type: 'string', enum: ['critical', 'major', 'minor'] },
          route: { type: 'string' },
          steps: { type: 'string' },
          expected: { type: 'string' },
          actual: { type: 'string' },
          screenshot: { type: 'string' },
          suspectedFile: { type: 'string' },
        },
        required: ['severity', 'steps', 'expected', 'actual'],
      },
    },
  },
  required: ['summary', 'bugs'],
}

const input = typeof args === 'string' ? { feature: args } : args || {}
if (!input.feature) return { error: 'Pass args: { feature: "...", files: ["..."] }' }
const files = input.files || []
const builder = input.builder || 'geo-builder'
const own = files.length
  ? `You own exactly these files: ${files.join(', ')}. Edit nothing else.`
  : 'Choose the minimal set of feature-owned files (see the ownership rules in CLAUDE.md); do not edit [core] files.'
const server = 'A dev server may already be running at http://localhost:8765. If it is not reachable, start your own with python3 tools/serve.py on a free port and kill it when done.'

phase('Build')
const build = await agent(
  `Implement this Borderline Curious feature end-to-end.\n\nFEATURE:\n${input.feature}\n\n${own}\n${server}\nFollow CLAUDE.md (spec, conventions, engine contract). Verify with tools/shot.py: zero console errors, 1440x900 + 390x844 screenshots, a full play-through including give up and the results screen.`,
  { agentType: builder, label: 'build', phase: 'Build' },
)

phase('Review')
const review = await agent(
  `Review this freshly built Borderline Curious feature. Read the code paths, verify every claim, and return only substantiated findings.\n\nFEATURE:\n${input.feature}\nFILES: ${files.join(', ') || '(see builder report)'}\n${server}\n\nBUILDER REPORT:\n${build}`,
  { agentType: 'code-reviewer', schema: FINDINGS, label: 'review', phase: 'Review' },
)

let fix = null
if (review && review.findings && review.findings.length) {
  phase('Fix')
  fix = await agent(
    `Fix these code-review findings in your feature (only in files you own; list anything needing core changes under CORE CHANGE REQUESTS). Re-verify with tools/shot.py.\n\nFEATURE:\n${input.feature}\nFILES: ${files.join(', ')}\n${server}\n\nFINDINGS:\n${JSON.stringify(review.findings, null, 2)}`,
    { agentType: builder, label: 'fix review', phase: 'Fix' },
  )
}

phase('QA')
const qa = await agent(
  `Play-test this Borderline Curious feature like a real learner (headless via tools/shot.py) and report reproducible bugs. Do not edit files.\n\nFEATURE:\n${input.feature}\nFILES: ${files.join(', ')}\n${server}`,
  { agentType: 'qa-tester', schema: QA, label: 'qa', phase: 'QA' },
)

let polish = null
const bugs = ((qa && qa.bugs) || []).filter((b) => b.severity !== 'minor' || input.fixMinor !== false)
if (bugs.length) {
  phase('Polish')
  polish = await agent(
    `Fix these reproduced QA bugs (only in files you own; list anything needing core changes under CORE CHANGE REQUESTS). Re-verify each fix with tools/shot.py.\n\nFEATURE:\n${input.feature}\nFILES: ${files.join(', ')}\n${server}\n\nBUGS:\n${JSON.stringify(bugs, null, 2)}`,
    { agentType: builder, label: 'fix qa', phase: 'Polish' },
  )
}

return { feature: input.feature, build, review, fix, qa, polish }
