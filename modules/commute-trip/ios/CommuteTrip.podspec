Pod::Spec.new do |s|
  s.name           = 'CommuteTrip'
  s.version        = '1.0.0'
  s.summary        = 'Trip Live Activity for Commute'
  s.description    = 'Shows the trip on the Lock Screen, follows the drive in the background while a trip is on, and offers the arrival text.'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'CoreLocation', 'MapKit'
  s.weak_frameworks = 'ActivityKit'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift}"
end
