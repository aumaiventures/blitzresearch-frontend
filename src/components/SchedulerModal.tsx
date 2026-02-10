import { useState, useEffect } from 'react'
import { X, Loader2, Calendar, Clock, Mail, Globe, CheckCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/contexts/AuthContext'
import { createSchedulerJob, updateSchedulerJob, type SchedulerJob, type CreateSchedulerJobRequest, ApiResponseError } from '@/lib/api'
import { getUserFriendlyError } from '@/lib/errorHandling'

interface SchedulerModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess?: () => void
  initialAppUrl?: string
  editJob?: SchedulerJob | null
}

const WEEKDAYS = [
  { value: 'monday', label: 'Monday' },
  { value: 'tuesday', label: 'Tuesday' },
  { value: 'wednesday', label: 'Wednesday' },
  { value: 'thursday', label: 'Thursday' },
  { value: 'friday', label: 'Friday' },
  { value: 'saturday', label: 'Saturday' },
  { value: 'sunday', label: 'Sunday' },
]

// Generate time options with 30-minute increments (00:00, 00:30, 01:00, 01:30, ..., 23:30)
const TIME_OPTIONS = Array.from({ length: 48 }, (_, i) => {
  const hours = Math.floor(i / 2)
  const minutes = (i % 2) * 30
  const hourStr = hours.toString().padStart(2, '0')
  const minuteStr = minutes.toString().padStart(2, '0')
  return { value: `${hourStr}:${minuteStr}`, label: `${hourStr}:${minuteStr}` }
})

const LOCALE_OPTIONS = [
  { value: 'en_IN', label: 'English (India)' },
  { value: 'en_US', label: 'English (US)' },
  { value: 'en_GB', label: 'English (UK)' },
]

export function SchedulerModal({ isOpen, onClose, onSuccess, initialAppUrl = '', editJob }: SchedulerModalProps) {
  const { token, userPlan } = useAuth()
  const [appUrl, setAppUrl] = useState(initialAppUrl)
  const [weekday, setWeekday] = useState<'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday'>('monday')
  const [timeHhmm, setTimeHhmm] = useState('09:00')
  const [customTime, setCustomTime] = useState('')
  const [useCustomTime, setUseCustomTime] = useState(false)
  const [primaryEmail, setPrimaryEmail] = useState('')
  const [additionalEmail, setAdditionalEmail] = useState('')
  const [locale, setLocale] = useState('en_IN')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [createdJob, setCreatedJob] = useState<SchedulerJob | null>(null)

  // Load user email from plan
  useEffect(() => {
    if (userPlan?.email) {
      setPrimaryEmail(userPlan.email)
    }
  }, [userPlan])

  // Load edit job data
  useEffect(() => {
    if (editJob) {
      setAppUrl(editJob.app_url)
      // Ensure weekday is a valid value
      const validWeekdays: Array<'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday'> = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
      const jobWeekday = editJob.weekday.toLowerCase() as typeof weekday
      setWeekday(validWeekdays.includes(jobWeekday) ? jobWeekday : 'monday')
      const jobTime = editJob.time_hhmm
      // Check if time is in the dropdown options, if not, use custom time
      const isInOptions = TIME_OPTIONS.some(opt => opt.value === jobTime)
      if (!isInOptions) {
        setCustomTime(jobTime)
        setUseCustomTime(true)
        setTimeHhmm('09:00') // Set a default for dropdown (won't be used)
      } else {
        setTimeHhmm(jobTime)
        setUseCustomTime(false)
        setCustomTime('')
      }
      setLocale(editJob.locale || 'en_IN')
      if (editJob.recipients.length > 0) {
        setPrimaryEmail(editJob.recipients[0])
        if (editJob.recipients.length > 1) {
          setAdditionalEmail(editJob.recipients[1])
        }
      }
    } else {
      // Reset for new job
      setAppUrl(initialAppUrl)
      setWeekday('monday')
      setTimeHhmm('09:00')
      setCustomTime('')
      setUseCustomTime(false)
      setLocale('en_IN')
      setAdditionalEmail('')
    }
  }, [editJob, initialAppUrl])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!token) {
      setError('Please log in first')
      return
    }

    if (!appUrl.trim()) {
      setError('Please enter a Play Store app URL')
      return
    }

    // Validate email
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!primaryEmail.trim() || !emailRegex.test(primaryEmail.trim())) {
      setError('Please enter a valid primary email address')
      return
    }

    const recipients = [primaryEmail.trim()]
    if (additionalEmail.trim() && emailRegex.test(additionalEmail.trim())) {
      recipients.push(additionalEmail.trim())
    }

    // Validate and use custom time if provided, otherwise use dropdown time
    const finalTime = useCustomTime ? customTime.trim() : timeHhmm
    const timeRegex = /^([0-1][0-9]|2[0-3]):[0-5][0-9]$/
    if (!timeRegex.test(finalTime)) {
      setError('Please enter a valid time in HH:MM format (e.g., 09:30 or 15:45)')
      return
    }

    setIsSubmitting(true)
    setError(null)

    try {
      const payload: CreateSchedulerJobRequest = {
        app_url: appUrl.trim(),
        weekday: weekday as 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday',
        time_hhmm: finalTime,
        timezone: 'Asia/Kolkata',
        recipients,
        locale: locale || undefined,
      }

      if (editJob) {
        // Update existing job
        const response = await updateSchedulerJob(token, editJob.id, payload)
        setCreatedJob(response.job)
      } else {
        // Create new job
        const response = await createSchedulerJob(token, payload)
        setCreatedJob(response.job)
      }

      setSuccess(true)
      if (onSuccess) {
        onSuccess()
      }
    } catch (err) {
      if (err instanceof ApiResponseError) {
        const friendlyError = getUserFriendlyError(err, userPlan?.tier)
        setError(friendlyError.message)
      } else if (err instanceof Error) {
        setError(err.message)
      } else {
        setError('An unexpected error occurred')
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  const formatNextRun = (nextRunAt?: string) => {
    if (!nextRunAt) return 'Not scheduled'
    try {
      const date = new Date(nextRunAt)
      return date.toLocaleString('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Kolkata',
      })
    } catch {
      return nextRunAt
    }
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl p-6 max-w-lg w-full shadow-xl max-h-[90vh] overflow-y-auto">
        {success ? (
          // Success state
          <div className="space-y-4">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-green-100 flex items-center justify-center">
                  <CheckCircle className="w-6 h-6 text-green-600" />
                </div>
                <h2 className="text-xl font-bold text-black">Weekly monitor {editJob ? 'updated' : 'created'}</h2>
              </div>
              <button
                onClick={onClose}
                className="text-gray-400 hover:text-gray-600 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <p className="text-sm text-gray-600">
                Next report: <span className="font-semibold text-black">{formatNextRun(createdJob?.next_run_at)}</span>
              </p>
              <p className="text-xs text-gray-500">
                Each weekly run analyzes up to 500 recent reviews and emails a summary + link to the full report.
              </p>
            </div>

            <div className="flex gap-3 pt-4">
              <Button
                onClick={() => {
                  // Navigate to schedules page
                  window.location.href = '/settings?tab=schedules'
                }}
                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white"
              >
                View schedules
              </Button>
              <Button
                onClick={onClose}
                className="flex-1 bg-gray-600 hover:bg-gray-700 text-white"
              >
                Done
              </Button>
            </div>
          </div>
        ) : (
          // Form state
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="flex items-start justify-between">
              <h2 className="text-xl font-bold text-black">Weekly Bug Monitor</h2>
              <button
                type="button"
                onClick={onClose}
                className="text-gray-400 hover:text-gray-600 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* App URL */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-black flex items-center gap-2">
                <span>App URL</span>
              </label>
              <Input
                type="url"
                value={appUrl}
                onChange={(e) => setAppUrl(e.target.value)}
                placeholder="https://play.google.com/store/apps/details?id=..."
                disabled={isSubmitting}
                className="bg-white text-black border-gray-300"
                required
              />
            </div>

            {/* Day and Time */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-black flex items-center gap-2">
                  <Calendar className="w-4 h-4" />
                  <span>Day of week</span>
                </label>
                <select
                  value={weekday}
                  onChange={(e) => setWeekday(e.target.value as typeof weekday)}
                  disabled={isSubmitting}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md bg-white text-black"
                >
                  {WEEKDAYS.map((day) => (
                    <option key={day.value} value={day.value}>
                      {day.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-black flex items-center gap-2">
                  <Clock className="w-4 h-4" />
                  <span>Time</span>
                </label>
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="useCustomTime"
                      checked={useCustomTime}
                      onChange={(e) => {
                        setUseCustomTime(e.target.checked)
                        if (!e.target.checked) {
                          setCustomTime('')
                        }
                      }}
                      disabled={isSubmitting}
                      className="w-4 h-4"
                    />
                    <label htmlFor="useCustomTime" className="text-sm text-gray-600 cursor-pointer">
                      Use custom time
                    </label>
                  </div>
                  {useCustomTime ? (
                    <Input
                      type="text"
                      value={customTime}
                      onChange={(e) => setCustomTime(e.target.value)}
                      placeholder="HH:MM (e.g., 15:30)"
                      disabled={isSubmitting}
                      className="bg-white text-black border-gray-300"
                      pattern="^([0-1][0-9]|2[0-3]):[0-5][0-9]$"
                    />
                  ) : (
                    <select
                      value={timeHhmm}
                      onChange={(e) => setTimeHhmm(e.target.value)}
                      disabled={isSubmitting}
                      className="w-full px-3 py-2 border border-gray-300 rounded-md bg-white text-black"
                    >
                      {TIME_OPTIONS.map((time) => (
                        <option key={time.value} value={time.value}>
                          {time.label}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                {useCustomTime && (
                  <p className="text-xs text-gray-500">
                    Enter time in 24-hour format (HH:MM), e.g., 15:30 for 3:30 PM
                  </p>
                )}
              </div>
            </div>

            {/* Recipient emails */}
            <div className="space-y-3">
              <label className="text-sm font-medium text-black flex items-center gap-2">
                <Mail className="w-4 h-4" />
                <span>Recipient email(s)</span>
              </label>
              <Input
                type="email"
                value={primaryEmail}
                onChange={(e) => setPrimaryEmail(e.target.value)}
                placeholder="your@email.com"
                disabled={isSubmitting}
                className="bg-white text-black border-gray-300"
                required
              />
              <Input
                type="email"
                value={additionalEmail}
                onChange={(e) => setAdditionalEmail(e.target.value)}
                placeholder="Additional email (optional)"
                disabled={isSubmitting}
                className="bg-white text-black border-gray-300"
              />
            </div>

            {/* Locale */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-black flex items-center gap-2">
                <Globe className="w-4 h-4" />
                <span>Locale (optional)</span>
              </label>
              <select
                value={locale}
                onChange={(e) => setLocale(e.target.value)}
                disabled={isSubmitting}
                className="w-full px-3 py-2 border border-gray-300 rounded-md bg-white text-black"
              >
                {LOCALE_OPTIONS.map((loc) => (
                  <option key={loc.value} value={loc.value}>
                    {loc.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Helper note */}
            <p className="text-xs text-gray-500">
              Each weekly run analyzes up to 500 recent reviews and emails a summary + link to the full report.
            </p>

            {/* Error message */}
            {error && (
              <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-red-600 text-sm">
                {error}
              </div>
            )}

            {/* Buttons */}
            <div className="flex gap-3 pt-4">
              <Button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="flex-1 bg-gray-600 hover:bg-gray-700 text-white"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting}
                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    {editJob ? 'Updating...' : 'Creating...'}
                  </>
                ) : (
                  editJob ? 'Update weekly monitor' : 'Create weekly monitor'
                )}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

