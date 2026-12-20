Pod::Spec.new do |s|
  s.name           = 'CommuteRoute'
  s.version        = '1.0.0'
  s.summary        = 'Apple Maps drive time and route for Commute'
  s.description    = 'Wraps MKDirections so the app can show live-traffic drive times and route lines.'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'MapKit', 'CoreLocation', 'MediaPlayer', 'UIKit'
  s.weak_frameworks = 'WeatherKit'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift}"
end
