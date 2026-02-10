import { useState, useEffect } from 'react'
import { X, Loader2, Calendar, Clock, Mail, Globe, CheckCircle, AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/contexts/AuthContext'
import { createSchedulerJob, type CreateSchedulerJobRequest, ApiResponseError } from '@/lib/api'
import { getUserFriendlyError } from '@/lib/errorHandling'
import { dispatchNavigateToSettingsSchedules } from '@/lib/navigation'

interface BugHunterSchedulerModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess?: () => void
  initialAppUrl?: string
  reportType?: 'QUICK' | 'STANDARD' | 'DEEP'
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

export function BugHunterSchedulerModal({ 
  isOpen, 
  onClose, 
  onSuccess, 
  initialAppUrl = '',
  reportType = 'QUICK'
}: BugHunterSchedulerModalProps) {
  const { token, userPlan, credits } = useAuth()
  const [appUrl, setAppUrl] = useState(initialAppUrl)
  const [scheduleType, setScheduleType] = useState<'csv' | 'report'>('csv')
  const [weekday, setWeekday] = useState<'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday'>('monday')
  const [timeHhmm, setTimeHhmm] = useState('09:00')
  const [customTime, setCustomTime] = useState('')
  const [useCustomTime, setUseCustomTime] = useState(false)
  const [primaryEmail, setPrimaryEmail] = useState('')
  const [additionalEmail, setAdditionalEmail] = useState('')
  const [locale, setLocale] = useState('en_IN')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showSuccess, setShowSuccess] = useState(false)
  const [nextRunAt, setNextRunAt] = useState<string | null>(null)
  const [savedRecipients, setSavedRecipients] = useState<string[]>([])

  // Reset form when modal opens/closes
  useEffect(() => {
    if (isOpen) {
      setAppUrl(initialAppUrl)
      setScheduleType('csv')
      setWeekday('monday')
      setTimeHhmm('09:00')
      setCustomTime('')
      setUseCustomTime(false)
      // Pre-populate with user's email if available
      setPrimaryEmail(userPlan?.email || '')
      setAdditionalEmail('')
      setLocale('en_IN')
      setError(null)
      setShowSuccess(false)
      setNextRunAt(null)
      setSavedRecipients([])
    }
  }, [isOpen, userPlan?.email, initialAppUrl])

  // Calculate next run date
  useEffect(() => {
    if (!isOpen) return
    
    const calculateNextRun = () => {
      const now = new Date()
      const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
      const targetDay = dayNames.indexOf(weekday)
      const [hours, minutes] = useCustomTime && customTime 
        ? customTime.split(':').map(Number)
        : timeHhmm.split(':').map(Number)
      
      const nextRun = new Date(now)
      nextRun.setHours(hours, minutes, 0, 0)
      
      // Find next occurrence of target day
      const daysUntilTarget = (targetDay - nextRun.getDay() + 7) % 7
      if (daysUntilTarget === 0 && nextRun <= now) {
        nextRun.setDate(nextRun.getDate() + 7)
      } else {
        nextRun.setDate(nextRun.getDate() + daysUntilTarget)
      }
      
      return nextRun.toLocaleString('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Kolkata',
      })
    }
    
    setNextRunAt(calculateNextRun())
  }, [weekday, timeHhmm, customTime, useCustomTime, isOpen])

  if (!isOpen) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!token) return

    if (!appUrl.trim()) {
      setError('App URL is required')
      return
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!primaryEmail.trim() || !emailRegex.test(primaryEmail.trim())) {
      setError('Please enter a valid primary email address')
      return
    }

    // Check credits for report scheduling
    if (scheduleType === 'report' && credits < 5) {
      setError('You need at least 5 credits to schedule weekly reports. Please add credits first.')
      return
    }

    const recipients = [primaryEmail.trim()]
    if (additionalEmail.trim() && emailRegex.test(additionalEmail.trim())) {
      recipients.push(additionalEmail.trim())
    }

    const finalTime = useCustomTime && customTime ? customTime : timeHhmm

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
        schedule_type: scheduleType,
        job_type: 'bug_hunter',
        max_reviews: 500,
        report_type: scheduleType === 'report' ? reportType : undefined,
      }

      await createSchedulerJob(token, payload)
      
      // Store recipients for success message
      setSavedRecipients(recipients)
      setShowSuccess(true)
      // Don't call onSuccess immediately - let user see success message first
    } catch (err: any) {
      console.error('Error creating scheduler job:', err)
      if (err instanceof ApiResponseError) {
        const friendlyError = getUserFriendlyError(err, userPlan?.tier)
        setError(friendlyError.message)
      } else {
        setError(err.message || 'Failed to create schedule. Please try again.')
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleViewSchedules = () => {
    onClose()
    dispatchNavigateToSettingsSchedules()
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-xl">
        {!showSuccess ? (
          <>
            <div className="flex items-center justify-between p-6 border-b border-gray-200">
              <h2 className="text-2xl font-bold text-black">Schedule Weekly Bug Hunter</h2>
              <button
                onClick={onClose}
                className="text-gray-400 hover:text-gray-600 transition-colors"
                disabled={isSubmitting}
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-6">
              {/* App URL */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Play Store App URL
                </label>
                <Input
                  type="url"
                  value={appUrl}
                  onChange={(e) => setAppUrl(e.target.value)}
                  placeholder="https://play.google.com/store/apps/details?id=..."
                  disabled={isSubmitting}
                  required
                />
                <p className="text-xs text-gray-500 mt-1">
                  This is the app we’ll monitor weekly (up to 500 recent reviews).
                </p>
              </div>

              {/* Schedule Type Selection */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-3">
                  What would you like to schedule?
                </label>
                <div className="space-y-3">
                  <label className="flex items-start p-4 border-2 border-gray-200 rounded-lg cursor-pointer hover:border-blue-500 transition-colors">
                    <input
                      type="radio"
                      name="scheduleType"
                      value="csv"
                      checked={scheduleType === 'csv'}
                      onChange={(e) => setScheduleType(e.target.value as 'csv' | 'report')}
                      className="mt-1 mr-3"
                    />
                    <div className="flex-1">
                      <div className="font-medium text-black">Weekly CSV Extraction (FREE)</div>
                      <div className="text-sm text-gray-600 mt-1">
                        Get a CSV file with the latest reviews emailed to you every week.
                      </div>
                    </div>
                  </label>
                  
                  <label className="flex items-start p-4 border-2 border-gray-200 rounded-lg cursor-pointer hover:border-blue-500 transition-colors">
                    <input
                      type="radio"
                      name="scheduleType"
                      value="report"
                      checked={scheduleType === 'report'}
                      onChange={(e) => setScheduleType(e.target.value as 'csv' | 'report')}
                      className="mt-1 mr-3"
                    />
                    <div className="flex-1">
                      <div className="font-medium text-black">Weekly AI Report (5 credits per week)</div>
                      <div className="text-sm text-gray-600 mt-1">
                        Get a full AI-powered bug analysis report emailed to you every week.
                      </div>
                      {scheduleType === 'report' && (
                        <div className="mt-2 p-3 bg-amber-50 border border-amber-200 rounded flex items-start gap-2">
                          <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                          <div className="text-sm text-amber-800">
                            <div className="font-medium">Credit Warning</div>
                            <div className="mt-1">
                              Each weekly report will use <strong>5 credits</strong>. Make sure you have enough credits available.
                              {credits < 5 && (
                                <span className="block mt-1 text-red-600">
                                  You currently have {credits} credits. Please add more credits before scheduling.
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </label>
                </div>
              </div>

              {/* Schedule Details */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    <Calendar className="w-4 h-4 inline mr-1" />
                    Day of Week
                  </label>
                  <select
                    value={weekday}
                    onChange={(e) => setWeekday(e.target.value as typeof weekday)}
                    disabled={isSubmitting}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md bg-white text-black"
                  >
                    {WEEKDAYS.map(day => (
                      <option key={day.value} value={day.value}>{day.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    <Clock className="w-4 h-4 inline mr-1" />
                    Time (IST)
                  </label>
                  <div className="space-y-2">
                    {!useCustomTime ? (
                      <select
                        value={timeHhmm}
                        onChange={(e) => setTimeHhmm(e.target.value)}
                        disabled={isSubmitting}
                        className="w-full px-3 py-2 border border-gray-300 rounded-md bg-white text-black"
                      >
                        {TIME_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                    ) : (
                      <Input
                        type="text"
                        value={customTime}
                        onChange={(e) => setCustomTime(e.target.value)}
                        placeholder="HH:MM (e.g., 15:30)"
                        disabled={isSubmitting}
                        className="w-full"
                      />
                    )}
                    <label className="flex items-center text-sm text-gray-600">
                      <input
                        type="checkbox"
                        checked={useCustomTime}
                        onChange={(e) => setUseCustomTime(e.target.checked)}
                        className="mr-2"
                      />
                      Use custom time
                    </label>
                  </div>
                </div>
              </div>

              {nextRunAt && (
                <div className="p-3 bg-blue-50 border border-blue-200 rounded text-sm text-blue-800">
                  <strong>Next run:</strong> {nextRunAt}
                </div>
              )}

              {/* Email Recipients */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  <Mail className="w-4 h-4 inline mr-1" />
                  Email Recipients
                </label>
                <Input
                  type="email"
                  value={primaryEmail}
                  onChange={(e) => setPrimaryEmail(e.target.value)}
                  placeholder="Primary email (required)"
                  disabled={isSubmitting}
                  required
                  className="mb-2"
                />
                <Input
                  type="email"
                  value={additionalEmail}
                  onChange={(e) => setAdditionalEmail(e.target.value)}
                  placeholder="Additional email (optional)"
                  disabled={isSubmitting}
                />
                <p className="text-xs text-gray-500 mt-1">
                  We’ll email the CSV/report to these addresses after each weekly run.
                </p>
              </div>

              {/* Locale */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  <Globe className="w-4 h-4 inline mr-1" />
                  Locale (Optional)
                </label>
                <select
                  value={locale}
                  onChange={(e) => setLocale(e.target.value)}
                  disabled={isSubmitting}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md bg-white text-black"
                >
                  {LOCALE_OPTIONS.map(opt => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>

              {error && (
                <div className="p-3 bg-red-50 border border-red-200 rounded text-sm text-red-600">
                  {error}
                </div>
              )}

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
                  disabled={isSubmitting || (scheduleType === 'report' && credits < 5)}
                  className="flex-1 bg-blue-600 hover:bg-blue-700 text-white"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Creating...
                    </>
                  ) : (
                    'Create Weekly Schedule'
                  )}
                </Button>
              </div>
            </form>
          </>
        ) : (
          <div className="p-6">
            <div className="text-center mb-6">
              <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <CheckCircle className="w-8 h-8 text-green-600" />
              </div>
              <h3 className="text-2xl font-bold text-green-700 mb-2">Schedule Set Successfully!</h3>
            </div>
            
            <div className="bg-green-50 border border-green-200 rounded-lg p-4 mb-6">
              <p className="text-sm text-green-800 mb-2">
                <strong>Look out for a mail at:</strong>
              </p>
              {nextRunAt && (
                <p className="text-sm text-green-800 mb-2">
                  <strong>{nextRunAt}</strong>
                </p>
              )}
              {savedRecipients.length > 0 && (
                <p className="text-sm text-green-800">
                  <strong>In your mailbox:</strong> {savedRecipients.join(', ')}
                </p>
              )}
            </div>
            
            <div className="flex gap-3">
              <Button
                onClick={handleViewSchedules}
                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white"
              >
                View All Schedules
              </Button>
              <Button
                onClick={() => {
                  if (onSuccess) onSuccess()
                  onClose()
                }}
                className="flex-1 bg-gray-600 hover:bg-gray-700 text-white"
              >
                Done
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

