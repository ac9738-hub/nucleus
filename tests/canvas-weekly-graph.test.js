'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { buildWeeklySchedule } = require('../app/canvas/api')

function makeCanvasData() {
  return {
    courses: [{ id: '101', name: 'Bio 101', start_at: '2025-01-01T00:00:00Z' }],
    assignments: {
      101: [{
        id: 'a1',
        name: 'HW 1',
        due_at: '2025-03-10T12:00:00Z',
        html_url: 'https://canvas.test/courses/101/assignments/a1'
      }]
    },
    file: { 101: [] },
    modules: { 101: [{ id: 'm1', name: 'Week 1', position: 1 }] },
    module_items: {
      101: {
        m1: [{
          type: 'Assignment',
          content_id: 'a1',
          title: 'HW 1',
          position: 1,
          html_url: 'https://canvas.test/courses/101/assignments/a1'
        }]
      }
    },
    pages: { 101: [] }
  }
}

function weeklyEventNames(schedule) {
  return (schedule['101'] || []).flatMap(week => (
    (week.events || []).map(entry => entry.event && entry.event.name)
  )).filter(Boolean)
}

test('weekly schedules use parser graph only for explicit live-session refresh', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nucleus-weekly-graph-'))
  try {
    const canvasData = makeCanvasData()
    fs.writeFileSync(path.join(root, 'canvas_data.json'), JSON.stringify(canvasData), 'utf8')
    fs.writeFileSync(path.join(root, 'canvas_graph.json'), JSON.stringify({
      events: [{
        courseid: '101',
        eventid: 'midterm',
        name: 'Midterm',
        startdate: '2025-03-10T15:00:00Z',
        type: 'test'
      }],
      syllabi: {}
    }), 'utf8')

    assert.deepEqual(weeklyEventNames(buildWeeklySchedule(canvasData, root)), [])
    assert.deepEqual(weeklyEventNames(buildWeeklySchedule(canvasData, root, { useGraph: true })), ['Midterm'])
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
