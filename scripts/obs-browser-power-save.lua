obs = obslua

local function optimize_browser_sources()
  local sources = obs.obs_enum_sources()
  if sources == nil then return end
  for _, source in ipairs(sources) do
    if obs.obs_source_get_id(source) == "browser_source" then
      local settings = obs.obs_source_get_settings(source)
      obs.obs_data_set_bool(settings, "shutdown", true)
      obs.obs_source_update(source, settings)
      obs.obs_data_release(settings)
    end
  end
  obs.source_list_release(sources)
end

function script_description()
  return "ARABWEST browser-source power saver. Hidden browser sources shut down automatically."
end

function script_load(settings)
  optimize_browser_sources()
end

function script_update(settings)
  optimize_browser_sources()
end
