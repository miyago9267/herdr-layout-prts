-- Called through nvim --remote-expr: one tabpage per Herdr space.
-- mode "has": switch to the space's tabpage if it exists. mode "go": create or switch, then open file.
return function(mode, sid, dir, file)
  _G.prts_tabs = _G.prts_tabs or {}
  local tp = _G.prts_tabs[sid]
  local live = tp and vim.api.nvim_tabpage_is_valid(tp)
  if mode == "has" then
    if not live then return "0" end
    vim.api.nvim_set_current_tabpage(tp)
    return "1"
  end
  if live then
    vim.api.nvim_set_current_tabpage(tp)
  else
    local used = false
    for _, t in pairs(_G.prts_tabs) do if vim.api.nvim_tabpage_is_valid(t) then used = true end end
    if used then vim.cmd("tabnew") end
    _G.prts_tabs[sid] = vim.api.nvim_get_current_tabpage()
    vim.cmd("tcd " .. vim.fn.fnameescape(dir))
  end
  if file ~= "" then vim.cmd("edit " .. vim.fn.fnameescape(file)) end
  return vim.fn.expand("%:p")
end
