--!nocheck
-- Run in Studio's command bar, in a place that is never saved. Makes one of
-- each class Studio can make and reads every property a script can read and
-- set, as text in the forms Copy as JSON writes. Leaves the result in
-- StringValues under ServerStorage.ZZ_Defaults; Copy as JSON on them, save the
-- clipboard, and pass that file to scripts/build-studio-json-defaults.mjs.
local rs = game:GetService("ReflectionService")
local http = game:GetService("HttpService")
local function g9(v) return string.format("%.9g", v) end
local function g6(v) return string.format("%.6g", v) end
local NORMALS = { "Right", "Top", "Back", "Left", "Bottom", "Front" }
local function text(v, et)
	local t = typeof(v)
	if t == "boolean" then return tostring(v) end
	if t == "number" then
		if et == "float" then return g9(v) end
		if et == "double" then return string.format("%.20g", v) end
		if et == "int" or et == "int64" then return string.format("%d", v) end
		return "?num:" .. tostring(et)
	end
	if t == "string" then return v end
	if t == "EnumItem" then return v.Name end
	if t == "Vector3" then return g9(v.X) .. ", " .. g9(v.Y) .. ", " .. g9(v.Z) end
	if t == "Vector2" then return g9(v.X) .. ", " .. g9(v.Y) end
	if t == "Vector3int16" then return v.X .. ", " .. v.Y .. ", " .. v.Z end
	if t == "Vector2int16" then return v.X .. ", " .. v.Y end
	if t == "Color3" then return g6(v.R) .. ", " .. g6(v.G) .. ", " .. g6(v.B) end
	if t == "UDim" then return g9(v.Scale) .. ", " .. v.Offset end
	if t == "UDim2" then
		return "{" .. g9(v.X.Scale) .. ", " .. v.X.Offset .. "}, {" .. g9(v.Y.Scale) .. ", " .. v.Y.Offset .. "}"
	end
	if t == "Rect" then return g9(v.Min.X) .. ", " .. g9(v.Min.Y) .. ", " .. g9(v.Max.X) .. ", " .. g9(v.Max.Y) end
	if t == "NumberRange" then return g6(v.Min) .. " " .. g6(v.Max) .. " " end
	if t == "NumberSequence" then
		local s = ""
		for _, k in v.Keypoints do s ..= g6(k.Time) .. " " .. g6(k.Value) .. " " .. g6(k.Envelope) .. " " end
		return s
	end
	if t == "ColorSequence" then
		local s = ""
		for _, k in v.Keypoints do
			s ..= g6(k.Time) .. " " .. g6(k.Value.R) .. " " .. g6(k.Value.G) .. " " .. g6(k.Value.B) .. " 0 "
		end
		return s
	end
	if t == "CFrame" then
		local c = { v:GetComponents() }
		for i, x in c do c[i] = g9(x) end
		return table.concat(c, ", ")
	end
	if t == "Faces" then
		local s = {}
		for _, n in NORMALS do if v[n] then table.insert(s, n) end end
		return table.concat(s, ", ")
	end
	if t == "Axes" then
		local s = {}
		for _, n in { "X", "Y", "Z" } do if v[n] then table.insert(s, n) end end
		return table.concat(s, ", ")
	end
	if t == "PhysicalProperties" then
		return g9(v.Density) .. ", " .. g9(v.Friction) .. ", " .. g9(v.Elasticity) .. ", "
			.. g9(v.FrictionWeight) .. ", " .. g9(v.ElasticityWeight) .. ", " .. g9(v.AcousticAbsorption)
	end
	return nil, t
end
local result, n = {}, 0
for _, cls in rs:GetClasses() do
	local ok, inst = pcall(Instance.new, cls.Name)
	if ok and inst then
		local row = {}
		local okp, props = pcall(function() return rs:GetPropertiesOfClass(cls.Name) end)
		if okp then
			for _, p in props do
				if p.Permits and p.Permits.Read ~= nil and p.Permits.Write ~= nil and p.Name ~= "Parent" then
					local okv, v = pcall(function() return inst[p.Name] end)
					if okv then
						local s = text(v, p.Type.EngineType)
						row[p.Name] = { if s == nil then false else s, p.Serialized and 1 or 0, p.Type.EngineType }
					end
				end
			end
		end
		result[cls.Name] = { super = cls.Superclass, props = row }
		pcall(function() inst:Destroy() end)
		n += 1
		if n % 40 == 0 then task.wait() end
	end
end
for _, cls in rs:GetClasses() do
	if not result[cls.Name] then result[cls.Name] = { super = cls.Superclass, abstract = true } end
end
local json = http:JSONEncode({ classes = result, version = version() })
local old = game.ServerStorage:FindFirstChild("ZZ_Defaults")
if old then old:Destroy() end
local f = Instance.new("Folder")
f.Name = "ZZ_Defaults"
local i = 0
for start = 1, #json, 150000 do
	i += 1
	local sv = Instance.new("StringValue")
	sv.Name = string.format("Part%02d", i)
	sv.Value = json:sub(start, start + 149999)
	sv.Parent = f
end
f.Parent = game.ServerStorage
print(n .. " classes in " .. i .. " parts")
