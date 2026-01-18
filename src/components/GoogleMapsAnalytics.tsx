import React, { useEffect, useRef, useState } from 'react'

interface GoogleMapsComputed {
  thresholds?: {
    V_p90: number
    V_p70: number
    V_p30: number
    R_p70: number
  }
  heat?: {
    supply: Array<{ location: { lat: number; lng: number }; weight: number }>
    attention: Array<{ location: { lat: number; lng: number }; weight: number }>
  }
  clusters?: Array<{
    cluster_id: string
    centroid: { lat: number; lng: number }
    place_count: number
    leaders: number
    sum_reviews: number
    avg_rating_weighted?: number
    top_places?: Array<{ name: string; reviews: number }>
  }>
  white_space?: Array<{
    zone_id: string
    bbox: {
      sw: { lat: number; lng: number }
      ne: { lat: number; lng: number }
    }
    score: number
    reason: string
    stats: {
      place_count: number
      neighbor_reviews_sum?: number
      leaders_nearby?: number
    }
  }>
}

interface GoogleMapsPlace {
  place_id?: string
  name: string
  lat: number
  lng: number
  rating?: number | null
  user_ratings_total: number
  types?: string[]
  google_maps_url?: string
  address?: string
  archetype?: 'LEADER' | 'CHALLENGER' | 'LONG_TAIL' | 'LOW_SIGNAL'
  v_bucket?: 'P90+' | 'P70-90' | 'P30-70' | 'P0-30'
  r_bucket?: 'HIGH' | 'MID' | 'LOW' | 'NA'
}

interface GoogleMapsAnalyticsProps {
  computed?: GoogleMapsComputed
  places: GoogleMapsPlace[]
  center: { lat: number; lng: number }
  apiKey: string
  mapView: 'places' | 'heat' | 'white_space' | 'clusters'
  heatMode?: 'supply' | 'attention'
  radius: number
  onPanToLocation?: (lat: number, lng: number) => void
  panToCoords?: { lat: number; lng: number } | null
}

declare global {
  interface Window {
    google: any
    initGoogleMaps: () => void
  }
}

export const GoogleMapsAnalytics: React.FC<GoogleMapsAnalyticsProps> = ({
  computed,
  places,
  center,
  apiKey,
  mapView,
  heatMode = 'supply',
  radius,
  onPanToLocation,
  panToCoords,
}) => {
  const mapRef = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<any>(null)
  const [heatmap, setHeatmap] = useState<any>(null)
  const heatmapRef = useRef<any>(null) // Ref to track heatmap without causing re-renders
  const [markers, setMarkers] = useState<any[]>([])
  const [isLoaded, setIsLoaded] = useState(false)
  const [hasVisualization, setHasVisualization] = useState(false)
  const markersRef = useRef<any[]>([]) // Ref to track markers for cleanup without causing re-renders

  // Load Google Maps script
  useEffect(() => {
    // Check if already loaded
    if (window.google && window.google.maps) {
      setIsLoaded(true)
      if (window.google.maps.visualization) {
        setHasVisualization(true)
        console.log('✅ [GoogleMapsAnalytics] Google Maps and visualization library already loaded')
      } else {
        console.warn('⚠️ [GoogleMapsAnalytics] Google Maps loaded but visualization library not available')
      }
      return
    }

    if (!apiKey) {
      console.warn('⚠️ [GoogleMapsAnalytics] No API key provided')
      return
    }

    // Check if script is already being loaded
    const existingScript = document.querySelector(`script[src*="maps.googleapis.com"]`)
    if (existingScript) {
      const existingSrc = existingScript.getAttribute('src') || ''
      // Check if visualization library is included
      if (existingSrc.includes('visualization')) {
        console.log('⏳ [GoogleMapsAnalytics] Google Maps script already exists with visualization, waiting for load...')
        // Script exists with visualization, wait for it to load
        let attempts = 0
        const maxAttempts = 100 // 10 seconds total (100 * 100ms)
        const checkLoaded = setInterval(() => {
          attempts++
          if (window.google && window.google.maps) {
            setIsLoaded(true)
            if (window.google.maps.visualization) {
              setHasVisualization(true)
              console.log('✅ [GoogleMapsAnalytics] Visualization library now available')
              clearInterval(checkLoaded)
            } else if (attempts >= maxAttempts) {
              console.warn('⚠️ [GoogleMapsAnalytics] Google Maps loaded but visualization library not available')
              clearInterval(checkLoaded)
            }
          } else if (attempts >= maxAttempts) {
            clearInterval(checkLoaded)
            console.error('❌ [GoogleMapsAnalytics] Google Maps not loaded after 10 seconds')
          }
        }, 100)
        
        return () => clearInterval(checkLoaded)
      } else {
        // Script exists but doesn't have visualization - reload it
        console.log('⚠️ [GoogleMapsAnalytics] Existing script missing visualization library, reloading...')
        if (existingScript.parentNode) {
          existingScript.parentNode.removeChild(existingScript)
        }
        // Continue to load new script below
      }
    }

    console.log('📦 [GoogleMapsAnalytics] Loading Google Maps script with visualization library...')
    const script = document.createElement('script')
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=places,visualization`
    script.async = true
    script.defer = true
    script.onload = () => {
      console.log('📦 [GoogleMapsAnalytics] Script loaded, waiting for visualization library...')
      // Wait longer and check multiple times for visualization library
      let attempts = 0
      const maxAttempts = 50 // 5 seconds total (50 * 100ms)
      const checkVisualization = setInterval(() => {
        attempts++
        if (window.google && window.google.maps) {
          setIsLoaded(true)
          if (window.google.maps.visualization) {
            setHasVisualization(true)
            console.log('✅ [GoogleMapsAnalytics] Google Maps and visualization library loaded')
            clearInterval(checkVisualization)
          } else if (attempts >= maxAttempts) {
            clearInterval(checkVisualization)
            console.error('❌ [GoogleMapsAnalytics] Google Maps loaded but visualization library not available')
            console.warn('⚠️ [GoogleMapsAnalytics] Make sure your API key has "Maps JavaScript API" enabled with visualization library')
            console.warn('⚠️ [GoogleMapsAnalytics] The script URL should include: &libraries=visualization')
          }
        } else if (attempts >= maxAttempts) {
          clearInterval(checkVisualization)
          console.error('❌ [GoogleMapsAnalytics] Google Maps not loaded')
        }
      }, 100)
    }
    script.onerror = () => {
      console.error('❌ [GoogleMapsAnalytics] Failed to load Google Maps script')
    }
    document.head.appendChild(script)

    return () => {
      // Don't remove script on unmount as it might be used by other components
    }
  }, [apiKey])

  // Initialize map
  useEffect(() => {
    if (!isLoaded || !window.google || !window.google.maps || !mapRef.current) {
      if (!isLoaded) {
        console.log('⏳ [GoogleMapsAnalytics] Waiting for Google Maps to load...')
      }
      return
    }
    
    // Safety check for center
    if (!center || typeof center.lat !== 'number' || typeof center.lng !== 'number') {
      console.warn('⚠️ [GoogleMapsAnalytics] Invalid center, using default')
      const defaultCenter = { lat: 17.3850, lng: 78.4867 } // Default to Hyderabad
      const googleMap = new window.google.maps.Map(mapRef.current, {
        center: defaultCenter,
        zoom: 13,
        mapTypeControl: true,
        streetViewControl: false,
      })
      setMap(googleMap)
      return
    }

    console.log('🗺️ [GoogleMapsAnalytics] Initializing map at:', center)
    const googleMap = new window.google.maps.Map(mapRef.current, {
      center: { lat: center.lat, lng: center.lng },
      zoom: 13,
      mapTypeControl: true,
      streetViewControl: false,
    })

    // Add search radius circle
    new window.google.maps.Circle({
      strokeColor: '#3b82f6',
      strokeOpacity: 0.8,
      strokeWeight: 2,
      fillColor: '#3b82f6',
      fillOpacity: 0.1,
      map: googleMap,
      center: { lat: center.lat, lng: center.lng },
      radius: radius,
    })

    setMap(googleMap)
  }, [isLoaded, center, radius])

  // Handle pan to location
  useEffect(() => {
    if (!map || !panToCoords) return
    
    console.log('🗺️ [Google Maps] Panning to:', panToCoords)
    map.panTo({ lat: panToCoords.lat, lng: panToCoords.lng })
    map.setZoom(15)
    
    // Don't reset panToCoords here - let parent component manage it
  }, [map, panToCoords])

  // Render Places markers with archetype-based styling
  useEffect(() => {
    if (!map || mapView !== 'places' || !places) return

    // Clear existing markers
    markers.forEach((marker) => marker.setMap(null))
    const newMarkers: any[] = []

    places.forEach((place: GoogleMapsPlace) => {
      const lat = place.lat
      const lng = place.lng
      if (!lat || !lng || isNaN(lat) || isNaN(lng)) return

      const placeName = place.name || 'Unknown'
      const archetype = place.archetype || 'LONG_TAIL' // Default to LONG_TAIL if not provided
      
      // Style markers based on archetype (from backend)
      let iconColor = '#888888' // Default gray
      let markerSize = 6 // Default small
      let strokeWeight = 1
      let category = 'Long Tail'
      
      switch (archetype) {
        case 'LEADER':
          iconColor = '#FBBC04' // Yellow/Gold
          markerSize = 12 // Big pin
          strokeWeight = 3 // Strong outline
          category = 'Leader'
          break
        case 'CHALLENGER':
          iconColor = '#4285F4' // Blue
          markerSize = 8 // Medium pin
          strokeWeight = 2
          category = 'Challenger'
          break
        case 'LONG_TAIL':
          iconColor = '#888888' // Gray
          markerSize = 6 // Small pin
          strokeWeight = 1
          category = 'Long Tail'
          break
        case 'LOW_SIGNAL':
          iconColor = '#CCCCCC' // Light gray
          markerSize = 4 // Tiny pin
          strokeWeight = 1
          category = 'Low Signal / New'
          break
      }

      const marker = new window.google.maps.Marker({
        position: { lat, lng },
        map: map,
        icon: {
          path: window.google.maps.SymbolPath.CIRCLE,
          scale: markerSize,
          fillColor: iconColor,
          fillOpacity: 0.9,
          strokeColor: '#fff',
          strokeWeight: 2,
        },
        title: `${placeName} (${category})`,
      })

      const rating = place.Rating || place.rating || 'N/A'
      const reviews = place.Ratings_Total || place.user_ratings_total || place.reviews || 0
      const address = place.Address || place.formatted_address || place.address || ''

      const infoWindow = new window.google.maps.InfoWindow({
        content: `
          <div style="padding: 10px; max-width: 250px;">
            <div style="background: ${iconColor}; color: white; padding: 4px 8px; 
                        border-radius: 4px; display: inline-block; font-size: 11px; 
                        margin-bottom: 8px; font-weight: 600;">
              ${category}
            </div>
            <h3 style="margin: 0 0 8px 0; font-size: 16px; font-weight: 600;">${placeName}</h3>
            <p style="margin: 0; color: #666; font-size: 14px;">
              ⭐ ${rating} · ${reviews.toLocaleString()} reviews
            </p>
            ${address ? `<p style="margin: 8px 0 0 0; font-size: 12px; color: #888;">${address}</p>` : ''}
            ${place.Google_Maps_URL ? `<a href="${place.Google_Maps_URL}" target="_blank" style="color: #4285F4; text-decoration: none; font-size: 12px; margin-top: 8px; display: inline-block;">View on Google Maps →</a>` : ''}
          </div>
        `,
      })

      marker.addListener('click', () => infoWindow.open(map, marker))
      newMarkers.push(marker)
    })

    setMarkers(newMarkers)
  }, [map, mapView, places])

  // Render Heatmap from grid cells
  useEffect(() => {
    console.log('🔥 [GoogleMapsAnalytics] Heatmap effect triggered:', {
      hasMap: !!map,
      mapView,
      isHeatView: mapView === 'heat',
      hasHeatmap: !!heatmapRef.current
    })
    
    if (!map || mapView !== 'heat') {
      if (heatmapRef.current) {
        console.log('🔥 [GoogleMapsAnalytics] Clearing heatmap (mapView is not "heat")')
        try {
          heatmapRef.current.setMap(null)
        } catch (e) {
          console.error('Error removing heatmap:', e)
        }
        heatmapRef.current = null
        setHeatmap(null)
      }
      return
    }

    // Check if Google Maps API and visualization library are loaded
    if (!isLoaded || !window.google || !window.google.maps) {
      if (!isLoaded) {
        console.log('⏳ [GoogleMapsAnalytics] Waiting for Google Maps to load before rendering heatmap...')
      }
      return
    }

    // Check for visualization library
    if (!window.google?.maps?.visualization) {
      console.warn('⚠️ [GoogleMapsAnalytics] Visualization library not available')
      console.warn('⚠️ [GoogleMapsAnalytics] Make sure your Google Maps script includes: &libraries=visualization')
      if (heatmapRef.current) {
        try {
          heatmapRef.current.setMap(null)
        } catch (e) {
          console.error('Error removing heatmap:', e)
        }
        heatmapRef.current = null
        setHeatmap(null)
      }
      return
    }

    // Update hasVisualization state if needed
    if (!hasVisualization) {
      setHasVisualization(true)
    }

    try {
      // Use computed.heat data from backend (supply or attention based on heatMode)
      const heatData = heatMode === 'supply' 
        ? computed?.heat?.supply 
        : computed?.heat?.attention

      console.log('🔥 [GoogleMapsAnalytics] Heat mode:', heatMode)
      console.log('🔥 [GoogleMapsAnalytics] Computed heat data:', {
        hasComputed: !!computed,
        hasHeat: !!computed?.heat,
        hasSupply: !!computed?.heat?.supply,
        supplyLength: computed?.heat?.supply?.length || 0,
        hasAttention: !!computed?.heat?.attention,
        attentionLength: computed?.heat?.attention?.length || 0,
        selectedDataLength: heatData?.length || 0
      })

      if (!heatData || heatData.length === 0) {
        console.warn('⚠️ [GoogleMapsAnalytics] No heat data found for mode:', heatMode)
        console.warn('⚠️ [GoogleMapsAnalytics] Available data:', {
          computed: !!computed,
          heat: !!computed?.heat,
          supply: computed?.heat?.supply?.length || 0,
          attention: computed?.heat?.attention?.length || 0
        })
        if (heatmapRef.current) {
          try {
            heatmapRef.current.setMap(null)
          } catch (e) {
            console.error('Error removing heatmap:', e)
          }
          heatmapRef.current = null
          setHeatmap(null)
        }
        return
      }

      // Create heatmap data from backend computed.heat data
      // Backend now returns: {location: {lat, lng}, weight}
      const heatmapData = heatData
        .filter((point: any) => {
          try {
            // Handle both old format {lat, lng, weight} and new format {location: {lat, lng}, weight}
            const lat = point.location?.lat ?? point.lat
            const lng = point.location?.lng ?? point.lng
            const weight = point.weight || 1
            return weight > 0 && lat && lng && !isNaN(lat) && !isNaN(lng) && isFinite(lat) && isFinite(lng)
          } catch (e) {
            console.warn('Error filtering heatmap point:', e, point)
            return false
          }
        })
        .map((point: any) => {
          try {
            // Handle both old format {lat, lng, weight} and new format {location: {lat, lng}, weight}
            const lat = point.location?.lat ?? point.lat
            const lng = point.location?.lng ?? point.lng
            const weight = point.weight || 1
            return {
              location: new window.google.maps.LatLng(lat, lng),
              weight: weight
            }
          } catch (e) {
            console.warn('Error creating heatmap point:', e, point)
            return null
          }
        })
        .filter((point: any) => point !== null)

      // Clear existing heatmap if it exists
      if (heatmapRef.current) {
        try {
          heatmapRef.current.setMap(null)
        } catch (e) {
          console.error('Error removing existing heatmap:', e)
        }
        heatmapRef.current = null
      }

      if (heatmapData.length > 0) {
        console.log('🔥 [GoogleMapsAnalytics] Creating heatmap with', heatmapData.length, 'points')
        try {
          const newHeatmap = new window.google.maps.visualization.HeatmapLayer({
            data: heatmapData,
            map: map,
            radius: 50,
            opacity: 0.7,
            gradient: [
              'rgba(0, 255, 0, 0)',
              'rgba(0, 255, 0, 1)',
              'rgba(255, 255, 0, 1)',
              'rgba(255, 128, 0, 1)',
              'rgba(255, 0, 0, 1)',
            ],
          })
          heatmapRef.current = newHeatmap
          setHeatmap(newHeatmap)
          console.log('✅ [GoogleMapsAnalytics] Heatmap created and set on map:', {
            heatmapDataLength: heatmapData.length,
            mapView,
            heatmapSet: !!newHeatmap,
            heatmapOnMap: newHeatmap.getMap() === map
          })
          
          // Verify it's actually on the map
          setTimeout(() => {
            if (heatmapRef.current && mapView === 'heat') {
              const stillOnMap = heatmapRef.current.getMap() === map
              console.log('✅ [GoogleMapsAnalytics] Heatmap still active after 100ms:', {
                stillOnMap,
                mapView
              })
            } else {
              console.warn('⚠️ [GoogleMapsAnalytics] Heatmap may have been cleared')
            }
          }, 100)
        } catch (e) {
          console.error('❌ [GoogleMapsAnalytics] Error creating heatmap layer:', e)
        }
      } else {
        console.warn('⚠️ [GoogleMapsAnalytics] No valid heatmap data points after filtering')
      }
    } catch (error) {
      console.error('❌ [GoogleMapsAnalytics] Error in heatmap rendering:', error)
    }
  }, [map, computed, mapView, heatMode, isLoaded, hasVisualization])

  // Render Cluster markers (from computed.clusters)
  useEffect(() => {
    if (!map || mapView !== 'clusters') {
      // Clear cluster markers when not in cluster view
      if (markersRef.current.length > 0) {
        try {
          markersRef.current.forEach((m) => {
            try {
              m.setMap(null)
            } catch (e) {
              console.warn('Error removing marker:', e)
            }
          })
        } catch (e) {
          console.error('Error clearing markers:', e)
        }
        markersRef.current = []
        setMarkers([])
      }
      return
    }

    // Check if Google Maps API is loaded
    if (!isLoaded) {
      console.log('⏳ [GoogleMapsAnalytics] Waiting for Google Maps to load before rendering clusters...')
      return
    }

    if (!window.google || !window.google.maps) {
      console.error('⚠️ [GoogleMapsAnalytics] Google Maps API not loaded')
      return
    }

    try {
      // Use computed.clusters from backend
      const clustersData = computed?.clusters || []

      if (clustersData.length === 0) {
        console.warn('⚠️ [GoogleMapsAnalytics] No cluster data found in computed.clusters')
        if (markersRef.current.length > 0) {
          try {
            markersRef.current.forEach((m) => {
              try {
                m.setMap(null)
              } catch (e) {
                console.warn('Error removing marker:', e)
              }
            })
          } catch (e) {
            console.error('Error clearing markers:', e)
          }
          markersRef.current = []
          setMarkers([])
        }
        return
      }

      console.log('🔵 [GoogleMapsAnalytics] Rendering', clustersData.length, 'clusters')

      const clusterMarkers = clustersData
        .filter((cluster: any) => {
          try {
            // Use centroid from backend
            const lat = cluster.centroid?.lat
            const lng = cluster.centroid?.lng
            return lat && lng && !isNaN(lat) && !isNaN(lng) && isFinite(lat) && isFinite(lng)
          } catch (e) {
            console.warn('Error filtering cluster:', e, cluster)
            return false
          }
        })
        .map((cluster: any, idx: number) => {
          try {
            const lat = cluster.centroid?.lat
            const lng = cluster.centroid?.lng
            const placesCount = cluster.place_count || 0
            const clusterId = cluster.cluster_id || `C${idx + 1}`

            if (!lat || !lng || isNaN(lat) || isNaN(lng) || !isFinite(lat) || !isFinite(lng)) {
              console.warn('Invalid coordinates for cluster:', cluster)
              return null
            }

            const marker = new window.google.maps.Marker({
              position: { lat, lng },
              map: map,
              icon: {
                path: window.google.maps.SymbolPath.CIRCLE,
                scale: Math.min(20, 8 + placesCount / 5),
                fillColor: '#4285F4',
                fillOpacity: 0.8,
                strokeColor: '#1a73e8',
                strokeWeight: 2,
              },
              title: `${clusterId}: ${placesCount} places`,
            })

            const infoWindow = new window.google.maps.InfoWindow({
              content: `
                <div style="padding: 8px;">
                  <strong>${clusterId}</strong><br/>
                  Places: ${placesCount}<br/>
                  Leaders: ${cluster.leaders || 0}<br/>
                  Total Reviews: ${(cluster.sum_reviews || 0).toLocaleString()}<br/>
                  ${cluster.avg_rating_weighted ? `Avg Rating (weighted): ${cluster.avg_rating_weighted.toFixed(1)}` : ''}
                  ${cluster.top_places?.length ? `<br/><br/><strong>Top Places:</strong><br/>${cluster.top_places.slice(0, 3).map((p: any) => `${p.name} (${p.reviews} reviews)`).join('<br/>')}` : ''}
                </div>
              `,
            })

            marker.addListener('click', () => {
              try {
                infoWindow.open(map, marker)
              } catch (e) {
                console.error('Error opening info window:', e)
              }
            })
            return marker
          } catch (e) {
            console.error('Error creating cluster marker:', e, cluster)
            return null
          }
        })
        .filter((marker: any) => marker !== null)

      // Clear existing markers
      try {
        markersRef.current.forEach((m) => {
          try {
            m.setMap(null)
          } catch (e) {
            console.warn('Error removing existing marker:', e)
          }
        })
      } catch (e) {
        console.error('Error clearing existing markers:', e)
      }
      
      // Update both ref and state
      markersRef.current = clusterMarkers
      setMarkers(clusterMarkers)

      return () => {
        try {
          clusterMarkers.forEach((m) => {
            try {
              m.setMap(null)
            } catch (e) {
              console.warn('Error removing marker in cleanup:', e)
            }
          })
        } catch (e) {
          console.error('Error in cluster markers cleanup:', e)
        }
      }
    } catch (error) {
      console.error('❌ [GoogleMapsAnalytics] Error in cluster rendering:', error)
    }
  }, [map, computed, mapView, isLoaded])

  // Render White Space zones (from computed.white_space) - NEW IMPLEMENTATION
  useEffect(() => {
    if (!map || mapView !== 'white_space') {
      // Clear white space markers when not in white space view
      if (markersRef.current.length > 0) {
        try {
          markersRef.current.forEach((m: any) => {
            try {
              if (m.marker) m.marker.setMap(null)
              if (m.rectangle) m.rectangle.setMap(null)
            } catch (e) {
              console.warn('Error removing marker/rectangle:', e)
            }
          })
        } catch (e) {
          console.error('Error clearing markers:', e)
        }
        markersRef.current = []
        setMarkers([])
      }
      return
    }

    // Check if Google Maps API is loaded
    if (!isLoaded) {
      console.log('⏳ [GoogleMapsAnalytics] Waiting for Google Maps to load before rendering white space...')
      return
    }

    if (!window.google || !window.google.maps) {
      console.error('⚠️ [GoogleMapsAnalytics] Google Maps API not loaded')
      return
    }

    try {
      // Use computed.white_space from backend
      const whiteSpaceData = computed?.white_space || []

      if (whiteSpaceData.length === 0) {
        console.warn('⚠️ [GoogleMapsAnalytics] No white space data found in computed.white_space')
        if (markersRef.current.length > 0) {
          try {
            markersRef.current.forEach((m: any) => {
              try {
                if (m.marker) m.marker.setMap(null)
                if (m.rectangle) m.rectangle.setMap(null)
              } catch (e) {
                console.warn('Error removing marker/rectangle:', e)
              }
            })
          } catch (e) {
            console.error('Error clearing markers:', e)
          }
          markersRef.current = []
          setMarkers([])
        }
        return
      }

      console.log('⚪ [GoogleMapsAnalytics] Rendering', whiteSpaceData.length, 'white space zones')

      const whiteSpaceMarkers = whiteSpaceData
        .filter((zone: any) => {
          try {
            // Use bbox center or calculate from bbox
            const bbox = zone.bbox
            if (bbox?.sw && bbox?.ne) {
              const lat = (bbox.sw.lat + bbox.ne.lat) / 2
              const lng = (bbox.sw.lng + bbox.ne.lng) / 2
              return lat && lng && !isNaN(lat) && !isNaN(lng) && isFinite(lat) && isFinite(lng)
            }
            return false
          } catch (e) {
            console.warn('Error filtering white space zone:', e, zone)
            return false
          }
        })
        .map((zone: any, idx: number) => {
          try {
            const bbox = zone.bbox
            if (!bbox?.sw || !bbox?.ne) {
              console.warn('Invalid bbox for white space zone:', zone)
              return null
            }
            
            // Calculate center from bbox
            const lat = (bbox.sw.lat + bbox.ne.lat) / 2
            const lng = (bbox.sw.lng + bbox.ne.lng) / 2
            const zoneId = zone.zone_id || `W${idx + 1}`
            
            // Draw rectangle for bbox
            const rectangle = new window.google.maps.Rectangle({
              bounds: new window.google.maps.LatLngBounds(
                new window.google.maps.LatLng(bbox.sw.lat, bbox.sw.lng),
                new window.google.maps.LatLng(bbox.ne.lat, bbox.ne.lng)
              ),
              fillColor: '#FF6B6B',
              fillOpacity: 0.2,
              strokeColor: '#FF6B6B',
              strokeOpacity: 0.8,
              strokeWeight: 2,
              map: map,
            })

            // Add marker at center with label
            const marker = new window.google.maps.Marker({
              position: { lat, lng },
              map: map,
              icon: {
                path: window.google.maps.SymbolPath.CIRCLE,
                scale: 10,
                fillColor: '#FF6B6B',
                fillOpacity: 0.9,
                strokeColor: '#fff',
                strokeWeight: 2,
              },
              label: {
                text: zoneId,
                color: '#fff',
                fontSize: '12px',
                fontWeight: 'bold',
              },
              title: `${zoneId}: ${zone.reason || 'Opportunity zone'}`,
            })

            const infoWindow = new window.google.maps.InfoWindow({
              content: `
                <div style="padding: 8px; max-width: 250px;">
                  <strong>${zoneId}</strong><br/>
                  <div style="margin: 4px 0; padding: 4px; background: #f0f0f0; border-radius: 4px; font-size: 12px;">
                    ${zone.reason || 'Market opportunity zone'}
                  </div>
                  <div style="margin-top: 8px; font-size: 12px;">
                    Score: ${zone.score?.toFixed(1) || 'N/A'}<br/>
                    Places: ${zone.stats?.place_count || 0}<br/>
                    ${zone.stats?.neighbor_reviews_sum ? `Nearby Reviews: ${zone.stats.neighbor_reviews_sum.toLocaleString()}<br/>` : ''}
                    ${zone.stats?.leaders_nearby ? `Leaders Nearby: ${zone.stats.leaders_nearby}` : ''}
                  </div>
                </div>
              `,
            })

            marker.addListener('click', () => {
              try {
                infoWindow.open(map, marker)
                // Pan to zone center
                map.panTo({ lat, lng })
                map.setZoom(Math.max(map.getZoom() || 13, 14))
              } catch (e) {
                console.error('Error opening info window:', e)
              }
            })

            // Store both rectangle and marker for cleanup
            return { marker, rectangle }
          } catch (e) {
            console.error('Error creating white space zone:', e, zone)
            return null
          }
        })
        .filter((item: any) => item !== null)

      // Clear existing markers and rectangles
      try {
        markersRef.current.forEach((m: any) => {
          try {
            if (m.marker) m.marker.setMap(null)
            if (m.rectangle) m.rectangle.setMap(null)
          } catch (e) {
            console.warn('Error removing existing marker/rectangle:', e)
          }
        })
      } catch (e) {
        console.error('Error clearing existing markers:', e)
      }
      
      // Update both ref and state
      markersRef.current = whiteSpaceMarkers
      setMarkers(whiteSpaceMarkers.map((item: any) => item.marker))

      return () => {
        try {
          whiteSpaceMarkers.forEach((item: any) => {
            try {
              if (item.marker) item.marker.setMap(null)
              if (item.rectangle) item.rectangle.setMap(null)
            } catch (e) {
              console.warn('Error removing marker/rectangle in cleanup:', e)
            }
          })
        } catch (e) {
          console.error('Error in cleanup:', e)
        }
      }
    } catch (error) {
      console.error('❌ [GoogleMapsAnalytics] Error in white space rendering:', error)
    }
  }, [map, computed, mapView, isLoaded])


  if (!isLoaded) {
    return (
      <div className="w-full h-[500px] bg-gray-100 rounded-lg border border-gray-300 flex items-center justify-center">
        <div className="text-center text-gray-500">
          <p className="text-sm">Loading Google Maps...</p>
        </div>
      </div>
    )
  }

  return (
    <div>
      <div className="w-full h-[500px] rounded-lg border border-gray-300 overflow-hidden relative">
        <div ref={mapRef} style={{ width: '100%', height: '100%' }} />
        
        {/* Legend for Places view */}
        {mapView === 'places' && places.length > 0 && (
          <div style={{
            position: 'absolute',
            top: 10,
            right: 10,
            background: 'white',
            padding: '12px',
            borderRadius: '8px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
            zIndex: 1000,
            fontSize: '12px',
            minWidth: '180px'
          }}>
            <div style={{ fontWeight: 600, marginBottom: '8px', fontSize: '13px' }}>Place Archetypes</div>
            {[
              { label: 'Leader', color: '#FBBC04', size: 12 },
              { label: 'Challenger', color: '#4285F4', size: 8 },
              { label: 'Long Tail', color: '#888888', size: 6 },
              { label: 'Low Signal', color: '#CCCCCC', size: 4 }
            ].map(({ label, color, size }) => (
              <div key={label} style={{ display: 'flex', alignItems: 'center', marginBottom: '6px' }}>
                <div style={{
                  width: `${size}px`,
                  height: `${size}px`,
                  borderRadius: '50%',
                  backgroundColor: color,
                  border: '1px solid white',
                  marginRight: '8px',
                  flexShrink: 0
                }} />
                <span>{label}</span>
              </div>
            ))}
          </div>
        )}
        
        {/* Info overlay for White Space view (when no data) */}
        {mapView === 'white_space' && !computed?.white_space?.length && (
          <div style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            background: 'white',
            padding: '24px',
            borderRadius: '8px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
            zIndex: 1000,
            textAlign: 'center',
            maxWidth: '400px'
          }}>
            <div style={{ fontSize: '16px', fontWeight: 600, marginBottom: '8px' }}>White Space View</div>
            <div style={{ fontSize: '14px', color: '#666', marginBottom: '12px' }}>
              White space data will appear here after report generation
            </div>
            <div style={{ fontSize: '12px', color: '#999' }}>
              Generate a report to see market opportunity zones
            </div>
          </div>
        )}
        
        {/* Info overlay for Clusters view (when no data) */}
        {mapView === 'clusters' && !computed?.clusters?.length && (
          <div style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            background: 'white',
            padding: '24px',
            borderRadius: '8px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
            zIndex: 1000,
            textAlign: 'center',
            maxWidth: '400px'
          }}>
            <div style={{ fontSize: '16px', fontWeight: 600, marginBottom: '8px' }}>Clusters View</div>
            <div style={{ fontSize: '14px', color: '#666', marginBottom: '12px' }}>
              Cluster data will appear here after report generation
            </div>
            <div style={{ fontSize: '12px', color: '#999' }}>
              Generate a report to see market clusters
            </div>
          </div>
        )}
      </div>
      
      {/* Bottom Legend (alternative to overlay) */}
      {mapView === 'places' && (
        <div className="mt-3 flex flex-wrap gap-4 text-sm text-gray-700">
          <span><span className="inline-block w-3 h-3 rounded-full bg-[#FBBC04] mr-1"></span><strong>Leader</strong> (P90+ volume, P70+ rating)</span>
          <span><span className="inline-block w-3 h-3 rounded-full bg-[#4285F4] mr-1"></span><strong>Challenger</strong> (P70-90 volume, high quality)</span>
          <span><span className="inline-block w-3 h-3 rounded-full bg-[#888888] mr-1"></span><strong>Long Tail</strong> (everything else)</span>
          <span><span className="inline-block w-2 h-2 rounded-full bg-[#CCCCCC] mr-1"></span><strong>Low Signal</strong> (&lt;P30 volume or &lt;25 reviews)</span>
        </div>
      )}
    </div>
  )
}

