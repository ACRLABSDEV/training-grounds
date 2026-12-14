def hem_fit(x,y,z,hip,mid,half,old):
    if y>=hip:return z,old
    span=hip-mid
    h=max(0,min(1,(hip-y)/span))
    soft=h*h*(3-2*h)
    t=.46*h+.54*soft
    u=x/(half*1.22)
    z+=span*((.117-.10*min(1,u*u)+.019*u)*soft-.097*h*(1-h))
    return z,{"hips":1-.71*t,"shin_twist_r":.422*t,"shin_l":.226*t,"tabard_02":.062*t}
