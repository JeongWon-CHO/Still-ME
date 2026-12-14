Pod::Spec.new do |s|
  s.name = 'StillMeGoogleSignIn'
  s.version = '1.0.0'
  s.summary = 'Google Sign-In for the Still-Me iOS app'
  s.homepage = 'https://github.com/JeongWon-CHO/Still-ME'
  s.license = { :type => 'Proprietary' }
  s.author = 'Still-Me'
  s.platform = :ios, '16.4'
  s.swift_version = '5.9'
  s.source = { :git => 'https://github.com/JeongWon-CHO/Still-ME.git' }
  s.source_files = '*.swift'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.dependency 'GoogleSignIn', '10.1.0'
  # Expo enables modular headers for direct dependencies, as required by AppCheckCore.
  s.dependency 'GoogleUtilities/Environment'
  s.dependency 'RecaptchaInterop'
end
