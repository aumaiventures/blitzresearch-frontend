import { useState, useEffect, useCallback } from 'react'
import { Calendar, Mail, Globe, Edit, Trash2, Play, Pause, ChevronDown, ChevronUp, Loader2, ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/contexts/AuthContext'
import type { SchedulerJob, SchedulerJobRun } from '@/lib/api'
import * as api from '@/lib/api'
import { SchedulerModal } from '@/components/SchedulerModal'
import { getUserFriendlyError } from '@/lib/errorHandling'
import { dispatchNavigate } from '@/lib/navigation'

export function Schedules() {
  const { token, userPlan } = useAuth()
  const [jobs, setJobs] = useState<SchedulerJob[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editingJob, setEditingJob] = useState<SchedulerJob | null>(null)
  const [showToolPicker, setShowToolPicker] = useState(false)
  const [expandedRuns, setExpandedRuns] = useState<Set<string>>(new Set())
  const [jobRuns, setJobRuns] = useState<Record<string, SchedulerJobRun[]>>({})
  const [hasError, setHasError] = useState(false)

  const isProTier = userPlan?.tier === 'PRO'

  const loadJobs = useCallback(async () => {
    if (!token) {
      setIsLoading(false)
      return
    }
    
    setIsLoading(true)
    setError(null)
    setHasError(false)
    
    try {
      const response = await api.listSchedulerJobs(token)
      if (response && response.jobs) {
        setJobs(response.jobs)
      } else {
        setJobs([])
      }
      setHasError(false)
    } catch (err: any) {
      console.error('Error loading scheduler jobs:', err)
      setHasError(true)
      if (err instanceof Error) {
        // Check if it's a 500 error or backend unavailable
        if (err.message.includes('temporarily unavailable') || err.message.includes('500')) {
          setError('Scheduler service is temporarily unavailable. Please try again later.')
        } else {
          try {
            const friendlyError = getUserFriendlyError(err, userPlan?.tier)
            setError(friendlyError?.message || err.message || 'Failed to load schedules.')
          } catch (parseError) {
            console.error('Error parsing friendly error:', parseError)
            setError(err.message || 'Failed to load schedules. Please try again later.')
          }
        }
      } else {
        setError('Failed to load schedules. Please try again later.')
      }
    } finally {
      setIsLoading(false)
    }
  }, [token, userPlan?.tier])

  useEffect(() => {
    let mounted = true
    
    const initialize = async () => {
      if (!token) {
        if (mounted) setIsLoading(false)
        return
      }
      
      if (userPlan === null) {
        // Still loading user plan, keep loading state
        return
      }
      
      if (isProTier) {
        // Call loadJobs asynchronously
        try {
          await loadJobs()
        } catch (err) {
          if (mounted) {
            console.error('Error in useEffect calling loadJobs:', err)
            setIsLoading(false)
            setError('Failed to load schedules. Please refresh the page.')
            setHasError(true)
          }
        }
      } else {
        // User is not PRO, stop loading
        if (mounted) setIsLoading(false)
      }
    }
    
    initialize()
    
    return () => {
      mounted = false
    }
  }, [token, isProTier, userPlan, loadJobs])

  const loadJobRuns = useCallback(async (jobId: string) => {
    if (!token) return
    if (jobRuns[jobId]) return // Already loaded

    try {
      const response = await api.listSchedulerJobRuns(token, jobId, 10)
      setJobRuns(prev => ({ ...prev, [jobId]: response.runs }))
    } catch (err) {
      console.error('Failed to load job runs:', err)
    }
  }, [token])

  const handleToggleRuns = (jobId: string) => {
    const newExpanded = new Set(expandedRuns)
    if (newExpanded.has(jobId)) {
      newExpanded.delete(jobId)
    } else {
      newExpanded.add(jobId)
      loadJobRuns(jobId)
    }
    setExpandedRuns(newExpanded)
  }

  const handleToggleStatus = async (job: SchedulerJob) => {
    if (!token) return
    const newStatus = job.status === 'active' ? 'paused' : 'active'
    try {
      await api.updateSchedulerJob(token, job.id, { status: newStatus })
      await loadJobs()
    } catch (err: any) {
      const friendlyError = getUserFriendlyError(err, userPlan?.tier)
      setError(friendlyError.message)
    }
  }

  const handleDelete = async (jobId: string) => {
    if (!token) return
    if (!confirm('Are you sure you want to delete this schedule?')) return

    try {
      await api.deleteSchedulerJob(token, jobId)
      await loadJobs()
    } catch (err: any) {
      const friendlyError = getUserFriendlyError(err, userPlan?.tier)
      setError(friendlyError.message)
    }
  }

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return 'Never'
    try {
      return new Date(dateStr).toLocaleString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Kolkata',
      })
    } catch {
      return dateStr
    }
  }

  const formatSchedule = (job: SchedulerJob) => {
    const weekdayRaw = (job.weekday || 'monday').toString()
    const weekday = weekdayRaw.charAt(0).toUpperCase() + weekdayRaw.slice(1).toLowerCase()
    const time = job.time_hhmm || '09:00'
    return `Every week on ${weekday} at ${time} (IST)`
  }

  const handleCreateSchedule = () => {
    setShowToolPicker(true)
  }

  const goToBugHunterAndOpenSchedule = () => {
    localStorage.setItem('blitz_open_schedule', 'bug_hunter')
    dispatchNavigate({ mainNav: 'Play Store', nestedNav: 'Bug Hunter' })
  }

  const goToFormatMinerAndOpenSchedule = () => {
    localStorage.setItem('blitz_open_schedule', 'format_miner_topic')
    dispatchNavigate({ mainNav: 'YouTube', nestedNav: 'Format Miner' })
  }

  const getStatusBadge = (status: string) => {
    if (status === 'active') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium bg-green-100 text-green-800">
          <Play className="w-3 h-3" />
          Active
        </span>
      )
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium bg-gray-100 text-gray-800">
        <Pause className="w-3 h-3" />
        Paused
      </span>
    )
  }

  const getRunStatusBadge = (status: string) => {
    if (status === 'success') {
      return (
        <span className="inline-flex items-center px-2 py-1 rounded text-xs font-medium bg-green-100 text-green-800">
          Success
        </span>
      )
    }
    return (
      <span className="inline-flex items-center px-2 py-1 rounded text-xs font-medium bg-red-100 text-red-800">
        Failed
      </span>
    )
  }

  // Show loading state while userPlan is being fetched
  if (!userPlan && !hasError) {
    return (
      <div className="space-y-6">
        <h1 className="text-3xl font-semibold text-black">Schedules</h1>
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
        </div>
      </div>
    )
  }

  // Show error state if there's a critical error and no userPlan
  if (hasError && !userPlan) {
    return (
      <div className="space-y-6">
        <h1 className="text-3xl font-semibold text-black">Schedules</h1>
        <div className="bg-red-50 border border-red-200 rounded-lg p-6">
          <p className="text-red-600">Failed to load schedules. Please refresh the page.</p>
        </div>
      </div>
    )
  }

  if (!isProTier) {
    return (
      <div className="space-y-6">
        <h1 className="text-3xl font-semibold text-black">Schedules</h1>
        <div className="bg-gray-50 border-2 border-dashed border-gray-300 rounded-lg p-8 text-center">
          <p className="text-gray-600 mb-4">Weekly monitoring is available on Pro plan.</p>
          <Button
            onClick={() => window.open('https://blitzresearch.netlify.app/landingpage.html#pricing', '_blank')}
            className="bg-blue-600 hover:bg-blue-700 text-white"
          >
            Upgrade to Pro
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-semibold text-black">Schedules</h1>
        <Button
          onClick={handleCreateSchedule}
          className="bg-blue-600 hover:bg-blue-700 text-white"
        >
          <Calendar className="w-4 h-4 mr-2" />
          Create Schedule
        </Button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-red-600 text-sm">
          {error}
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
        </div>
      ) : jobs.length === 0 ? (
        <div className="bg-gray-50 border border-gray-200 rounded-lg p-8 text-center">
          <Calendar className="w-12 h-12 text-gray-400 mx-auto mb-4" />
          <p className="text-gray-600 mb-4">No schedules set up yet.</p>
          <Button
            onClick={handleCreateSchedule}
            className="bg-blue-600 hover:bg-blue-700 text-white"
          >
            Create schedule
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          {jobs.map((job) => (
            <div key={job.id} className="bg-white border border-gray-200 rounded-lg p-6">
              <div className="flex items-start justify-between mb-4">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    <h3 className="text-lg font-semibold text-black">
                      {job.job_type === 'bug_hunter' 
                        ? 'Bug Hunter' 
                        : job.job_type === 'format_miner_topic'
                        ? 'Format Miner (By Topic)'
                        : job.app_name || 'App Monitor'}
                    </h3>
                    {getStatusBadge(job.status)}
                    {job.schedule_type && (
                      <span className={`px-2 py-1 rounded text-xs font-medium ${
                        job.schedule_type === 'csv' 
                          ? 'bg-green-100 text-green-800' 
                          : 'bg-blue-100 text-blue-800'
                      }`}>
                        {job.schedule_type === 'csv' ? 'CSV' : 'Report'}
                      </span>
                    )}
                  </div>
                  {job.job_type === 'format_miner_topic' ? (
                    <p className="text-sm text-gray-600 mb-1">Topic: {job.topic || 'N/A'}</p>
                  ) : (
                    <p className="text-sm text-gray-600 mb-1 break-all">{job.app_url}</p>
                  )}
                  <div className="flex items-center gap-4 text-sm text-gray-600 mt-2">
                    <span className="flex items-center gap-1">
                      <Calendar className="w-4 h-4" />
                      {formatSchedule(job)}
                    </span>
                    <span className="flex items-center gap-1">
                      <Mail className="w-4 h-4" />
                      {job.recipients.length > 0
                        ? `${job.recipients.length} recipient${job.recipients.length !== 1 ? 's' : ''}`
                        : 'No recipients'}
                    </span>
                    {job.locale && (
                      <span className="flex items-center gap-1">
                        <Globe className="w-4 h-4" />
                        {job.locale}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    onClick={() => handleToggleStatus(job)}
                    variant="outline"
                    size="sm"
                    className="border-gray-300"
                  >
                    {job.status === 'active' ? (
                      <>
                        <Pause className="w-4 h-4 mr-1" />
                        Pause
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4 mr-1" />
                        Resume
                      </>
                    )}
                  </Button>
                  <Button
                    onClick={() => setEditingJob(job)}
                    variant="outline"
                    size="sm"
                    className="border-gray-300"
                  >
                    <Edit className="w-4 h-4 mr-1" />
                    Edit
                  </Button>
                  <Button
                    onClick={() => handleDelete(job.id)}
                    variant="outline"
                    size="sm"
                    className="border-red-300 text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>

              {/* Last run status */}
              <div className="border-t border-gray-200 pt-4 mt-4">
                <div className="flex items-center justify-between mb-2">
                  <div className="text-sm text-gray-600">
                    {job.last_run_status === 'success' ? (
                      <span>Last report sent {formatDate(job.last_run_at)}</span>
                    ) : job.last_run_status === 'failed' ? (
                      <span className="text-red-600">
                        Last run failed: {job.last_run_error || 'Unknown error'}
                      </span>
                    ) : (
                      <span>No runs yet</span>
                    )}
                  </div>
                  {job.next_run_at && (
                    <span className="text-sm text-gray-600">
                      Next: {formatDate(job.next_run_at)}
                    </span>
                  )}
                </div>

                {/* View recent runs */}
                <button
                  onClick={() => handleToggleRuns(job.id)}
                  className="flex items-center gap-2 text-sm text-blue-600 hover:text-blue-700 mt-2"
                >
                  {expandedRuns.has(job.id) ? (
                    <>
                      <ChevronUp className="w-4 h-4" />
                      Hide recent runs
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-4 h-4" />
                      View recent runs
                    </>
                  )}
                </button>

                {expandedRuns.has(job.id) && jobRuns[job.id] && (
                  <div className="mt-4 space-y-2">
                    {jobRuns[job.id].length === 0 ? (
                      <p className="text-sm text-gray-500">No runs yet</p>
                    ) : (
                      jobRuns[job.id].map((run) => (
                        <div key={run.id} className="flex items-center justify-between p-3 bg-gray-50 rounded border border-gray-200">
                          <div className="flex items-center gap-3">
                            {getRunStatusBadge(run.status)}
                            <span className="text-sm text-gray-600">
                              {formatDate(run.started_at)}
                            </span>
                            {run.error_message && (
                              <span className="text-sm text-red-600">{run.error_message}</span>
                            )}
                          </div>
                          {run.report_url && (
                            <a
                              href={run.report_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sm text-blue-600 hover:text-blue-700 flex items-center gap-1"
                            >
                              View report
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Schedule Tool Picker (extensible for more tools later) */}
      {showToolPicker && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl p-6 max-w-md w-full shadow-xl">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xl font-bold text-black">Create a schedule</h2>
              <button
                onClick={() => setShowToolPicker(false)}
                className="text-gray-400 hover:text-gray-600 transition-colors"
                aria-label="Close"
              >
                <span className="text-2xl leading-none">×</span>
              </button>
            </div>
            <p className="text-sm text-gray-600 mb-4">
              Pick what you want to schedule. You’ll finish setup inside the tool.
            </p>

            <button
              onClick={() => {
                setShowToolPicker(false)
                goToBugHunterAndOpenSchedule()
              }}
              className="w-full text-left p-4 border border-gray-200 rounded-lg hover:border-blue-500 hover:bg-blue-50 transition-colors mb-3"
            >
              <div className="font-semibold text-black">Bug Hunter</div>
              <div className="text-sm text-gray-600 mt-1">
                Weekly CSV extraction (free) or weekly AI report (5 credits/week).
              </div>
            </button>

            <button
              onClick={() => {
                setShowToolPicker(false)
                goToFormatMinerAndOpenSchedule()
              }}
              className="w-full text-left p-4 border border-gray-200 rounded-lg hover:border-blue-500 hover:bg-blue-50 transition-colors"
            >
              <div className="font-semibold text-black">Format Miner (By Topic)</div>
              <div className="text-sm text-gray-600 mt-1">
                Weekly CSV extraction (free) or weekly AI report (5 credits/week).
              </div>
            </button>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      <SchedulerModal
        isOpen={editingJob !== null}
        onClose={() => setEditingJob(null)}
        onSuccess={() => {
          setEditingJob(null)
          loadJobs()
        }}
        editJob={editingJob}
      />
    </div>
  )
}

