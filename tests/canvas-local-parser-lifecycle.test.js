'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { EventEmitter } = require('node:events')

function makeJsonResponse(payload) {
  return {
    ok: true,
    status: 200,
    statusText: 'OK',
    headers: {
      get: () => null
    },
    json: async () => payload,
    text: async () => JSON.stringify(payload)
  }
}

test('local parser syncs do not reuse a process after sending completion sentinel', async () => {
  const childProcess = require('node:child_process')
  const originalSpawn = childProcess.spawn
  const originalFetch = global.fetch
  const previousPlacement = process.env.PARSER_PLACEMENT
  const apiPath = require.resolve('../app/canvas/api')
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nucleus-local-parser-'))
  const spawned = []
  let assignmentFetchCount = 0

  childProcess.spawn = () => {
    const proc = new EventEmitter()
    proc.stdout = new EventEmitter()
    proc.stderr = new EventEmitter()
    proc.killed = false
    proc.pid = 1000 + spawned.length
    proc.writes = []
    proc.stdin = {
      destroyed: false,
      writableEnded: false,
      write(line, _encoding, callback) {
        proc.writes.push(String(line))
        if (callback) callback()
        return true
      }
    }
    proc.kill = () => {
      proc.killed = true
    }
    spawned.push(proc)
    return proc
  }

  global.fetch = async url => {
    const text = String(url)
    if (text.includes('/api/v1/users/self')) {
      return makeJsonResponse({ id: 1, name: 'Student' })
    }
    if (text.includes('/api/v1/courses?')) {
      return makeJsonResponse([
        {
          id: 10,
          name: 'Course',
          workflow_state: 'available',
          default_view: 'modules',
          syllabus_body: '<p>Welcome</p>'
        }
      ])
    }
    if (text.includes('/api/v1/courses/10/assignments')) {
      assignmentFetchCount += 1
      return makeJsonResponse([
        {
          id: assignmentFetchCount,
          name: `Assignment ${assignmentFetchCount}`,
          description: '',
          due_at: null,
          submission_types: []
        }
      ])
    }
    return makeJsonResponse([])
  }

  process.env.PARSER_PLACEMENT = 'local_subprocess'
  delete require.cache[apiPath]
  const { createCanvasApi, killParserProcess } = require('../app/canvas/api')

  try {
    const api = createCanvasApi({
      canvasDataPath: path.join(root, 'canvas_data.json'),
      rootDir: root,
      getAuthState: () => ({
        canvasAuthCookie: 'cookie',
        canvasAuthCsrf: 'csrf',
        canvasBaseUrl: 'https://canvas.example'
      }),
      sendCanvasDataUpdate: () => {}
    })

    await api.setupCanvasData()
    assert.equal(spawned.length, 1)
    assert.ok(spawned[0].writes.includes('None\n'))

    await api.setupCanvasData()
    assert.equal(spawned.length, 2)
    assert.equal(spawned[0].killed, true)
    assert.ok(spawned[1].writes.some(line => line.includes('Assignment 2')))
    assert.ok(spawned[1].writes.includes('None\n'))

    killParserProcess()
  } finally {
    childProcess.spawn = originalSpawn
    global.fetch = originalFetch
    if (previousPlacement === undefined) {
      delete process.env.PARSER_PLACEMENT
    } else {
      process.env.PARSER_PLACEMENT = previousPlacement
    }
    delete require.cache[apiPath]
    fs.rmSync(root, { recursive: true, force: true })
  }
})
