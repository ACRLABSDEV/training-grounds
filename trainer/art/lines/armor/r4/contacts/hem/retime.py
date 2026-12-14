def hem_fit(x,y,z,hip,mid,half,old):
    if y>=hip:return z,old
    h=max(0,min(1,(hip-y)/(hip-mid)))
    t=h+.55*h*(1-h)
    return z,{"hips":1-.71*t,"shin_twist_r":.422*t,"shin_l":.226*t,"tabard_02":.062*t}
