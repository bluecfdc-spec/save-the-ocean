# 새로 만든 ios 프로젝트에 (1) 앱 안 플러그인 파일 (2) 위젯 타깃을 넣는다. prep.mjs 가 부른다.
require 'xcodeproj'
require 'fileutils'

bundle = ENV['BUNDLE_ID'] || 'com.divinegenesis.creambudget'
root = 'ios/App'
proj = Xcodeproj::Project.open("#{root}/App.xcodeproj")
app = proj.targets.find { |t| t.name == 'App' } or abort 'App 타깃이 없습니다'
grp = proj.main_group['App'] or abort 'App 그룹이 없습니다'

# (1) 앱: 플러그인 · 뷰컨트롤러 · App Group 권한
%w[BudgetWidgetPlugin.swift MainViewController.swift App.entitlements].each do |f|
  FileUtils.cp("native/App/#{f}", "#{root}/App/#{f}")
end
%w[BudgetWidgetPlugin.swift MainViewController.swift].each do |f|
  next if grp.files.any? { |x| x.path == f }
  app.source_build_phase.add_file_reference(grp.new_file(f))
end
grp.new_file('App.entitlements') unless grp.files.any? { |x| x.path == 'App.entitlements' }
app.build_configurations.each { |c| c.build_settings['CODE_SIGN_ENTITLEMENTS'] = 'App/App.entitlements' }

# 첫 화면을 우리 뷰컨트롤러로
sb = "#{root}/App/Base.lproj/Main.storyboard"
s = File.read(sb)
unless s.include?('MainViewController')
  s2 = s.sub('customClass="CAPBridgeViewController" customModule="Capacitor"', 'customClass="MainViewController" customModule="App" customModuleProvider="target"')
  abort 'Main.storyboard 에서 CAPBridgeViewController 를 찾지 못했습니다' if s2 == s
  File.write(sb, s2)
end

# (2) 위젯 타깃
unless proj.targets.any? { |t| t.name == 'BudgetWidget' }
  FileUtils.mkdir_p("#{root}/BudgetWidget")
  %w[BudgetWidget.swift Info.plist BudgetWidget.entitlements].each { |f| FileUtils.cp("native/BudgetWidget/#{f}", "#{root}/BudgetWidget/#{f}") }
  w = proj.new_target(:app_extension, 'BudgetWidget', :ios, '17.0')
  wg = proj.main_group.new_group('BudgetWidget', 'BudgetWidget')
  w.source_build_phase.add_file_reference(wg.new_file('BudgetWidget.swift'))
  wg.new_file('Info.plist')
  wg.new_file('BudgetWidget.entitlements')
  app_cfg = app.build_configurations.first.build_settings
  w.build_configurations.each do |c|
    b = c.build_settings
    b['PRODUCT_NAME'] = '$(TARGET_NAME)'
    b['PRODUCT_BUNDLE_IDENTIFIER'] = "#{bundle}.widget"
    b['INFOPLIST_FILE'] = 'BudgetWidget/Info.plist'
    b['GENERATE_INFOPLIST_FILE'] = 'NO'
    b['CODE_SIGN_ENTITLEMENTS'] = 'BudgetWidget/BudgetWidget.entitlements'
    b['SWIFT_VERSION'] = '5.0'
    b['IPHONEOS_DEPLOYMENT_TARGET'] = '17.0'
    b['TARGETED_DEVICE_FAMILY'] = '1,2'
    b['MARKETING_VERSION'] = app_cfg['MARKETING_VERSION'] || '1.0'
    b['CURRENT_PROJECT_VERSION'] = app_cfg['CURRENT_PROJECT_VERSION'] || '1'
    b['SKIP_INSTALL'] = 'YES'
    b['LD_RUNPATH_SEARCH_PATHS'] = ['$(inherited)', '@executable_path/Frameworks', '@executable_path/../../Frameworks']
    b['SWIFT_EMIT_LOC_STRINGS'] = 'YES'
  end
  app.add_dependency(w)
  embed = app.new_copy_files_build_phase('Embed Foundation Extensions')
  embed.dst_subfolder_spec = '13'
  bf = embed.add_file_reference(w.product_reference, true)
  bf.settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }
end

proj.save
puts '네이티브 추가 끝: 플러그인 + 위젯 타깃'
