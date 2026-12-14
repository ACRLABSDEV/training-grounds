def hem_fit(x,y,z,hip,mid,half,old):
    if y>=hip:return z,old
    span=hip-mid
    h=max(0,min(1,(hip-y)/span))
    smooth=h*h*(3-2*h)
    t=.55*h+.45*smooth
    edge=min(1,(x/(half*1.22))**2)
    z+=span*((.195-.104*edge)*smooth+.034*h*(1-h))
    return z,{"hips":1-.79*t,"foot_r":.55*t,"foot_l":.19*t,"tabard_01":.05*t}
