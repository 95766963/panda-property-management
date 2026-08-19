"use client";
import{createContext,useCallback,useContext,type ReactNode}from"react";
export type AppLocale="en"|"zh-CN";
const LocaleContext=createContext<AppLocale>("en");
export function LocaleProvider({locale,children}:{locale:AppLocale;children:ReactNode}){return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>}
export function useLocale(){return useContext(LocaleContext)}
export function useText(){const locale=useLocale(),text=useCallback((en:string,zh:string)=>locale==="zh-CN"?zh:en,[locale]);return{locale,zh:locale==="zh-CN",text};}
