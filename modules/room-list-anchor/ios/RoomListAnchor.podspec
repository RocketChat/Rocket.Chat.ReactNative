Pod::Spec.new do |s|
  s.name           = 'RoomListAnchor'
  s.version        = '1.0.0'
  s.summary        = 'Keeps the room message list aligned during viewport changes'
  s.author         = 'Rocket.Chat'
  s.homepage       = 'https://github.com/RocketChat/Rocket.Chat.ReactNative'
  s.license        = 'MIT'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/RocketChat/Rocket.Chat.ReactNative.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
